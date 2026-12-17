# الدليل الشامل لشرح أكواد وخوارزميات مشروع RailOpt (من منظور التقنية والبيزنس)

هذا المستند يشرح **كل طبقة وملف وخوارزمية** في مشروع **RailOpt**، وما هي المشكلة الفعلية التي يحلها كل جزء، وكيف يرتبط بالبيزنس (إدارة وحجز قطارات مصر + التحليل الأكاديمي للخوارزميات).

---

## 1. معمارية المشروع ككل (Architecture Overview)

المشروع مبني على معمارية طبقية نظيفة (**Layered Architecture**) تفصل قواعد البيزنس عن قاعدة البيانات وعن الخوارزميات وعن واجهة المستخدم:

```text
RailOpt.slnx
├── src/RailOpt.Domain          → الكيانات الأساسية وقواعد البيزنس الصافية (بدون EF Core أو UI)
├── src/RailOpt.Application     → خدمات حالات الاستخدام (البحث، الحجز، التقارير، التحليلات)
├── src/RailOpt.Infrastructure  → قاعدة البيانات (EF Core + SQL Server)، Identity، Migrations، Seeder
├── src/RailOpt.Analysis        → الخوارزميات الأكاديمية المستقلة 100% (Sorting, Selection, Knapsack, Benchmarks)
├── src/RailOpt.Visualization   → محرك الخريطة والمحاكاة (Read-Only لا يعدّل أي حجوزات حقيقية)
├── src/RailOpt.Web             → ASP.NET Core Web API (الـ Endpoints + Authentication + CORS)
├── frontend/railopt-client     → واجهة React + TypeScript + Tailwind + Recharts + Leaflet
├── scripts/                    → سكريبتات Python لتوليد وتحميل بيانات مصر والرحلات والركاب
└── tests/                      → اختبارات xUnit (Domain + Analysis + SQL Server Concurrency)
```

---

## 2. شرح كل طبقة وأكوادها ومشكلة البيزنس التي تحلها

### أولاً: طبقة الدومين (`src/RailOpt.Domain`)
تحتوي على القواعد التي **لا يجوز كسرها أبداً** في أي مكان في النظام:

| الملف | المشكلة التي يحلها في البيزنس |
| :--- | :--- |
| `Entities/Station.cs`, `Route.cs`, `RouteStation.cs` | تمثيل شبكة محطات مصر بإحداثياتها الجغرافية (`Latitude`, `Longitude`) وخطوط السير المرتبة (`Sequence`) والمسافات ومدة التوقف بكل محطة. |
| `Entities/Train.cs`, `TrainCarriage.cs`, `Seat.cs` | تمثيل القطار الفعلي وعرباته ومقاعده مع حفظ **الموقع الفيزيائي الحقيقي** (`Carriage`, `RowNumber`, `ColumnNumber`) والرقم التسلسلي العام (`SeatNumber`). |
| `Entities/TrainTrip.cs`, `TripSchedule.cs` | تمثيل تشغيل فعلي لقطار على خط معين في وقت محدد مع جدول وصول وقيام محسوب لكل محطة. |
| `Entities/Booking.cs`, `SeatReservation.cs`, `Ticket.cs` | تطبيق القاعدة الذهبية: **حجز واحد قد يحتوي عدة مقاعد، ولكن كل مقعد له `SeatReservation` خاص و`Ticket` مستقل**. |
| `Rules/RouteRules.cs` | يمنع إنشاء خط فيه أقل من محطتين، أو تكرار نفس المحطة، أو مسافات سالبة/صفرية بين المحطات. |
| `Rules/SeatNumberingRules.cs` | يضمن أن ترقيم المقاعد تسلسلي عبر القطار بالكامل (عربة 1: 1–60، عربة 2: 61–120) دون خلط بين الرقم التسلسلي والتجاور الفيزيائي. |
| `Rules/SegmentOverlapRules.cs` | يحل مشكلة **الحجز الجزئي للمقاطع (Segment-Based Booking)**: راكب من القاهرة لطنطا `[1, 3)` وراكب من طنطا للإسكندرية `[3, 5)` يمكنهما الجلوس على **نفس المقعد** لأن شرط التداخل هو `startA < endB && startB < endA`. |
| `Rules/ScheduleCalculator.cs` | يحسب أوقات الوصول والقيام تلقائياً لكل محطة بالمعادلة: `زمن السفر = (المسافة / السرعة) × 60` مع إضافة مدة التوقف (`StopDurationMinutes`). |
| `Rules/PricingRules.cs` | يحسب سعر التذكرة بناءً على **مسافة رحلة الراكب الفعلية فقط** (`JourneyDistanceKm × PricePerKm`) وليس طول الخط بالكامل. |

---

### ثانياً: طبقة التطبيق (`src/RailOpt.Application`)
تنسّق عمليات البيزنس وتربط الدومين بقاعدة البيانات والخوارزميات:

1. **`Services/TripSearchService.cs`**
   - **المشكلة التي يحلها**: البحث السريع عن الرحلات الصالحة وسط عشرات الآلاف من الرحلات (`52,000+` رحلة و`355,000+` جدول محطات).
   - **كيف يعمل**: يستخدم SQL Projection على `TripSchedules` بمساعدة الفهرس المركب `(StationId, DepartureDateTime)` للتحقق من وجود المحطتين على نفس الرحلة بالاتجاه الصحيح فقط (`src.Sequence < dst.Sequence`)، ثم يحسب عدد المقاعد المتاحة للمقطع المطلوب فقط.

2. **`Services/BookingService.cs`**
   - **المشكلة التي يحلها**: منع **الحجز المزدوج (Double Booking / Race Condition)** عند ضغط أكثر من عميل على آخر مقاعد متاحة في نفس اللحظة، والحفاظ على اتساق التذاكر والمقاعد عند التعديل أو الإلغاء.
   - **كيف يعمل**:
     - `GetProposedAllocationAsync`: يجلب المقاعد المتاحة للمقطع، يرتبها تصاعدياً بـ `SeatNumber`، ويقترح أول `K` مقاعد (First-K) مع عرض مخطط العربات الحقيقي (بدون قفل المقاعد قبل التأكيد).
     - `ConfirmBookingAsync`: يفتح SQL Transaction ويستدعي **`sp_getapplock`** على مستوى الرحلة (`RailOpt_Trip_{id}`) لكي لا تتداخل عمليتان على نفس القطار أبداً، ثم يعيد التحقق من التوافر، وينشئ `Booking` + `K` من `SeatReservation` + `K` من `Ticket` كعملية واحدة (Atomic).
     - `ModifyBookingSeatsAsync`: يسمح للعميل بزيادة المقاعد (يخصص `delta` مقاعد إضافية وتذاكر جديدة) أو تقليلها (يلغي التذاكر الزائدة ويحرر مقاعدها مع **الاحتفاظ بالسجل التاريخي** دون `DELETE`)، محافظاً دائماً على المعادلة:
       `Booking.NumberOfSeats == Active Tickets == Active SeatReservations`.
     - `CancelBookingAsync`: يلغي الحجز والتذاكر ويحرر المقاعد في معاملة ذرية واحدة قبل موعد القيام.

3. **`Services/RailwayAdminService.cs`**
   - إدارة CRUD للمحطات (مع الإحداثيات الجغرافية)، الخطوط، القطارات، العربات، والرحلات، مع **سياسة حماية** تمنع تعديل خط أو موعد رحلة عليها حجوزات مؤكدة.

4. **`Services/SortingReportService.cs`**
   - **المشكلة التي يحلها**: تمكين الأدمن من تحليل وترتيب 4 فئات مختلفة (`Trips`, `Trains`, `Passengers`, `Tickets`) بمعايير ديناميكية باستخدام خوارزميات المشروع المخصصة (**Merge Sort** و**Randomized QuickSort**) وليس `ORDER BY` أو `List.Sort()`.
   - **ميزة علمية مهمة**: يفصل تماماً بين وقت جلب البيانات من SQL (`DataFetchMs`) ووقت تنفيذ الخوارزمية الصافي (`AlgorithmElapsedMs`)، ويقيس استهلاك الذاكرة (`AllocatedBytes`)، ويتحقق تلقائياً من صحة الترتيب وعدم فقدان أو تكرار أي سجل.

5. **`Services/AnalyticsService.cs`**
   - **المشكلة التي يحلها**: الإجابة على أسئلة تشغيلية حقيقية للأدمن: أكثر القطارات تشغيلاً، أكثر الخطوط ازدحاماً، تطور الحجوزات عبر الزمن، متوسط مدة الرحلة، و**نسبة إشغال المقاعد الحقيقية على مستوى المقاطع**:
     $$\text{Occupancy} = \frac{\sum (\text{EndSequence} - \text{StartSequence})}{\text{TotalSeats} \times (\text{Stops} - 1)} \times 100\%$$

---

### ثالثاً: طبقة البنية التحتية (`src/RailOpt.Infrastructure`)
- **`Data/RailOptDbContext.cs`**: يربط EF Core 10 بـ SQL Server ويحتوي على `AcquireTripLockAsync` لتنفيذ `sp_getapplock`.
- **`Configurations/RailwayConfigurations.cs`**: الفهارس (Indexes)، القيود الفريدة (`Unique Constraints`)، وسلوك الحذف الآمن (`DeleteBehavior.Restrict`) لحفظ السجلات التاريخية.
- **`Identity/ApplicationUser.cs` و`UserDirectory.cs`**: استخدام ASP.NET Core Identity لحسابات العملاء والأدمن (`Customer`, `Admin`) بدون تخزين أي كلمات مرور نصية.
- **`Seeders/EgyptStationCoordinates.cs` و`DbSeeder.cs`**: إحداثيات WGS84 الموثقة لـ 52 محطة مصرية من مرسى مطروح والإسكندرية حتى أسوان والسد العالي.

---

### رابعاً: طبقة التصور والمحاكاة (`src/RailOpt.Visualization`)
- **`Services/RailwayVisualizationService.cs`**: خدمة **للقراءة فقط (`AsNoTracking`)** تحضر بيانات خريطة مصر (Leaflet)، وتحدد الخطوط المطابقة وغير المطابقة، وتشغّل خوارزمية الترتيب الحقيقية في الباك إند مع تسجيل خطوات التتبع (`SortVisualizationEvent`)، وتجهّز الخط الزمني للقطار ومقاطع حجوزات المقاعد لمحاكاة تحرير المقاعد عند وصول القطار لمحطة نزول الراكب — دون المساس بأي حجز حقيقي في قاعدة البيانات.

---

### خامساً: طبقة الـ Web API (`src/RailOpt.Web/Controllers/Api/`) وواجهة React (`frontend/railopt-client`)
- **API Controllers**: `AuthApiController`, `TripsApiController`, `BookingsApiController`, `AdminRailwayApiController`, `AdminReportsApiController`, `AdminAnalyticsApiController`, `VisualizationApiController`.
- **React Frontend**: واجهة حديثة بـ React 19 + TypeScript + Tailwind CSS + Recharts + Leaflet + Framer Motion مع `AdminLayout` (قائمة جانبية منظمة بـ 5 مجموعات + Dark/Light Mode) و`CustomerLayout`.

---

## 3. شرح مفصّل لخوارزمية 0/1 Knapsack (`src/RailOpt.Analysis/Optimization/KnapsackSolver.cs`)

### أ) ما هي المشكلة التي تحلها الخوارزمية في البيزنس؟
تخيّل أن لدينا **مقطع رحلة قطار** به سعة متاحة قدرها $W$ مقعد (مثلاً `12` مقعد متبقي)، ووصلتنا مجموعة من **طلبات الحجز الجماعية** (أو مجموعات سياحية/شركات)، حيث كل طلب $i$ له:
- **الوزن (`SeatsRequired` / $w_i$)**: عدد المقاعد التي يطلبها.
- **القيمة (`ExpectedRevenue` / $v_i$)**: العائد المالي المتوقع من قبول هذا الطلب.

**القيد الأساسي (0/1 Constraint)**: لا يمكن تجزئة الطلب! إما أن **نقبل الطلب بالكامل** ($x_i = 1$) أو **نرفضه بالكامل** ($x_i = 0$).

**الهدف**: اختيار مجموعة الطلبات التي تحقق **أعلى إيراد ممكن** دون تجاوز السعة $W$:
$$\text{Maximize } \sum_{i=1}^{n} v_i \cdot x_i \quad \text{subject to} \quad \sum_{i=1}^{n} w_i \cdot x_i \le W, \quad x_i \in \{0, 1\}$$

> **لماذا لا ينفع الاختيار العشوائي أو الجشع (Greedy)؟**
> لو أخذنا الطلب صاحب أعلى سعر للمقعد الواحد فقط، قد نترك مقاعد فارغة لا تكفي لباقي الطلبات فنخسر عائداً إجمالياً أعلى. البرمجة الديناميكية (**Dynamic Programming**) تضمن الوصول إلى **الحل الأمثل عالمياً (Global Optimum)**.

---

### ب) كيف تم تطبيق الكود في `KnapsackSolver.cs`؟

الملف يطبق **طريقتين** ويقارن بينهما:

#### 1. الطريقة القياسية `Solve` (2D Dynamic Programming)
- ننشئ جدولاً ثنائي الأبعاد `dp[n + 1, capacity + 1]` حيث `dp[i, w]` يمثل **أقصى عائد ممكن** باستخدام أول `i` طلبات وبسعة قصوى `w`.
- **علاقة التكرار (Recurrence Relation)**:
  ```csharp
  if (req.SeatsRequired > w)
  {
      // الطلب أكبر من السعة الحالية w → نرفضه ونأخذ أفضل حل من الطلبات السابقة
      dp[i, w] = dp[i - 1, w];
  }
  else
  {
      // نقارن بين: ترك الطلب vs أخذه + أفضل حل للسعة المتبقية (w - SeatsRequired)
      var without = dp[i - 1, w];
      var with = req.ExpectedRevenue + dp[i - 1, w - req.SeatsRequired];
      dp[i, w] = with > without ? with : without;
  }
  ```
- **إعادة بناء الطلبات المختارة (Reconstruction / Backtracking)**:
  بعد ملء الجدول، نرجع من `i = n` إلى `1`:
  ```csharp
  if (dp[i, remainingW] != dp[i - 1, remainingW])
  {
      // إذن الطلب رقم i تم اختياره بالفعل!
      selected.Add(requests[i - 1]);
      remainingW -= requests[i - 1].SeatsRequired;
  }
  ```
- **التعقيد**:
  - الزمني: $O(n \times W)$ (شبه متعدد الحدود — Pseudo-polynomial).
  - المكاني: $O(n \times W)$ (نحتفظ بالجدول بالكامل لإعادة البناء ولعرضه في صفحة الأدمن).

#### 2. الطريقة المحسّنة في الذاكرة `Solve1D` (1D Dynamic Programming)
- نستخدم مصفوفة واحدة فقط `decimal[capacity + 1]` بتعقيد مكاني **$O(W)$** فقط بدلاً من $O(n \times W)$.
- **النقطة الذكية في الكود**: الحلقة الداخلية تمشي **تنازلياً** (`for (var w = capacity; w >= req.SeatsRequired; w--)`)!
  - **لماذا تنازلياً؟** لأن `dp[w - req.SeatsRequired]` يجب أن يقرأ قيمة **الصف السابق (`i - 1`)** قبل تعديله في نفس الدورة؛ لو مشينا تصاعدياً لتم استخدام نفس الطلب أكثر من مرة (Unbounded Knapsack)، وهذا مخالف لشرط `0/1`.

#### 3. حدود الأمان والمقارنة (`SolveAndCompare`)
- لأن $O(n \times W)$ قد تستهلك ذاكرة ضخمة لو كانت $n$ و$W$ كبيرتين جداً، وضعنا حدود أمان صريحة (`MaxSafeItems = 200`, `MaxSafeCapacity = 2000`).
- دالة `SolveAndCompare` تشغّل الطريقتين مع قياس الزمن (`Stopwatch`) والذاكرة المخصصة (`GC.GetAllocatedBytesForCurrentThread()`) وتتحقق من تطابق النتيجتين (`ResultsMatch`).

---

### ج) كيف يرتبط `KnapsackSolver` بالموقع والبيزنس؟
1. **الباك إند (`AdminAnalyticsApiController.cs`)**: الـ Endpoint `POST /api/admin/algorithms/knapsack` يستدعي `_knapsack.SolveAndCompare(...)` ويدعم:
   - **سيناريو السكك الحديدية**: طلبات حجز جماعية لمقطع قطار (`REQ-101..REQ-108` بعدد مقاعد وإيراد متوقع).
   - **سيناريو المنتجات الأكاديمي**: `SyntheticProductDatasetGenerator` (الوزن مقابل الربح).
   - **طلبات مخصصة** يمررها الأدمن.
2. **الفرونت إند (`KnapsackOptimizationPage.tsx` على `/admin/algorithms/knapsack`)**:
   - يسمح للأدمن بتغيير السعة $W$ والتبديل بين سيناريو القطارات والمنتجات.
   - يعرض **أقصى إيراد ممكن**، **السعة المستخدمة والمتبقية**، **الطلبات المختارة**، **مقارنة الزمن والذاكرة بين 2D DP و 1D DP**، و**جدول الـ DP الكامل `dp[i][w]`** بصرياً.
3. **الفصل المعماري المهم**:
   كما نصّت المواصفات، **Knapsack** هو أداة تحليلية وأكاديمية لمساعدة الإدارة في فهم تعظيم الإيرادات (Revenue Optimization)، ولا يستبدل محرك الحجز الفعلي (`BookingService`) الذي يلتزم بحجز المقاعد الفوري حسب المقاطع (First-K + `sp_getapplock`).

---

## 4. ملخص باقي الخوارزميات الأكاديمية في `src/RailOpt.Analysis`

| الخوارزمية | الملف | التعقيد الزمني / المكاني | استخدامها في البيزنس والمشروع |
| :--- | :--- | :--- | :--- |
| **Merge Sort** | `Sorting/MergeSortAlgorithm.cs` | $O(n \log n)$ دائماً / $O(n)$ مساحة | خوارزمية **مستقرة (Stable)** لترتيب نتائج بحث العملاء، وتقارير الترتيب للأدمن، وتوليد خطوات التحريك في Stage 7 من المحاكاة. |
| **Randomized QuickSort** | `Sorting/RandomizedQuickSortAlgorithm.cs` | متوقع $O(n \log n)$، أسوأ حالة $O(n^2)$ / مكدس $O(\log n)$ | يستخدم **3-Way Partitioning (Dutch National Flag)** للتعامل الممتاز مع القيم المكررة + Pivot عشوائي لمنع أسوأ حالة على البيانات المرتبة مسبقاً + Tail-Call على القسم الأكبر. |
| **Randomized Quickselect** | `Selection/QuickSelectAlgorithm.cs` | متوقع $O(n)$، أسوأ حالة $O(n^2)$ | إيجاد أرخص $K$ رحلة، الوسيط (Median) للأسعار، أو أعلى $K$ حجز ربحية في قاعدة البيانات **دون ترتيب المصفوفة بالكامل**. |
| **Benchmarking Service** | `Benchmarking/SortingBenchmarkService.cs` | يقيس أحجام `100` إلى `100,000` على 5 توزيعات | يولّد البيانات خارج المؤقت، ينفذ Warm-up، ويحسب المتوسط والحد الأدنى/الأقصى والانحراف المعياري والذاكرة المخصصة للـ Analysis Dashboard. |
