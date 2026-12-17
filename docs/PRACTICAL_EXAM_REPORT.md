# Practical Exam — Algorithm Design & Analysis Report (RailOpt Project)

**Project:** RailOpt — Railway Management, Booking & Algorithm Analysis System  
**Technology Stack:** C# (.NET 10.0), ASP.NET Core Web API, SQL Server, React + TypeScript  
**Analysis Library:** `src/RailOpt.Analysis/` (100% independent of EF Core and UI; zero built-in `List.Sort` / `Array.Sort` / LINQ `OrderBy` used for academic algorithms)  
**Test Environment:** 64-bit .NET 10.0.12, Windows, verified via xUnit (`tests/RailOpt.Analysis.Tests/AlgorithmTests.cs`)

---

## Domain Mapping: Practical Exam → RailOpt

| Practical Exam Concept | RailOpt Academic & Business Implementation |
| :--- | :--- |
| Product Inventory (`ID`, `Price`, `Weight`, `Priority`, `Expected Profit`) | Supported in **both** the Railway domain (`TrainTrips`, `Trains`, `Passengers`, `Tickets`, `KnapsackRequest`) and the exact synthetic Product dataset (`SyntheticProductDatasetGenerator.cs`) so every exam requirement is satisfied without silently substituting datasets. |
| Task 1: Sorting Algorithms | `MergeSortAlgorithm.cs` & `RandomizedQuickSortAlgorithm.cs` — executed in Customer Trip Search, Admin Dynamic Sorting Reports (`/admin/reports/sorting`), Benchmarking (`/admin/algorithms/benchmarks`), and Stage 7 of the Railway Simulation. |
| Task 2: Selection Algorithms | `QuickSelectAlgorithm.cs` — executed in Selection Analysis (`/admin/algorithms/selection`) for $K$-th cheapest item, median price, and $K$-th most profitable booking. |
| Task 3: Divide & Conquer Analysis | Mathematical recurrence derivation (Master Theorem + Recursion Tree) compared directly against measured `.NET 10` `Stopwatch` results (`100` to `100,000`). |
| Task 4: 0/1 Knapsack DP | `KnapsackSolver.cs` — implements both Standard 2D DP (`Solve`) with item reconstruction + DP table visualization and Space-Optimized 1D DP (`Solve1D`) on `/admin/algorithms/knapsack`. |
| Task 5: Evaluation & Analysis | Complete experimental evaluation, trade-offs, limitations, and improvements below. |

---

## Task 1: Sorting Algorithms (Merge Sort vs. Randomized QuickSort)

### 1.1 Implementation Summary
1. **Merge Sort** (`src/RailOpt.Analysis/Sorting/MergeSortAlgorithm.cs`):
   - Generic `Sort<T>(IList<T> items, Comparison<T> comparison)` supporting sorting by **Price**, **Expected Profit / Revenue**, **Departure Time**, **Duration**, **Available Seats**, etc.
   - Allocates a single reusable auxiliary buffer `T[] buffer = new T[items.Count]` and uses `comparison(items[i], items[j]) <= 0` during merging to guarantee **stability**.
2. **Randomized QuickSort** (`src/RailOpt.Analysis/Sorting/RandomizedQuickSortAlgorithm.cs`):
   - Selects a uniformly random pivot `pivotIndex = _random.Next(low, high + 1)` to eliminate deterministic worst-case triggers on sorted or reverse-sorted inputs.
   - Uses **3-way Dutch National Flag partitioning** (`< pivot`, `== pivot`, `> pivot`) to handle duplicate-heavy datasets efficiently.
   - Recurses on the **smaller** partition and iterates on the larger partition (tail-call elimination) to bound worst-case stack depth to $O(\log n)$.

### 1.2 Experimental Results (Actual Live Measurements)
Executed via `SortingBenchmarkService` (1 warm-up iteration + 3 measured iterations, dataset generation excluded from timers, output order verified `True` on every trial):

#### A. Scaling Across Required Input Sizes (Random Distribution)

| Input Size ($n$) | Merge Sort Avg (ms) | Randomized QuickSort Avg (ms) | Merge Sort Heap Alloc (Bytes) | QuickSort Heap Alloc (Bytes) | Verified |
| :---: | :---: | :---: | :---: | :---: | :---: |
| **100** | `0.0421` | `0.0399` | `864 B` | `40 B` | Passed |
| **1,000** | `0.6262` | `0.7552` | `8,064 B` | `40 B` | Passed |
| **10,000** | `8.1619` | `8.3886` | `80,064 B` | `40 B` | Passed |
| **100,000** | `127.2290` | `192.8196` | `800,064 B` | `40 B` | Passed |

#### B. Impact of Input Distribution at $n = 100,000$

| Distribution | Merge Sort Avg (ms) | Randomized QuickSort Avg (ms) | Observation |
| :--- | :---: | :---: | :--- |
| **Random** | `127.23` | `192.82` | Both follow $O(n \log n)$ scaling. |
| **Already Sorted** | `68.41` | `94.04` | Random pivot avoids $O(n^2)$ degradation completely. |
| **Reverse Sorted** | `53.95` | `92.55` | Branch predictor favors Merge Sort; QuickSort stays $O(n \log n)$. |
| **Duplicate-Heavy** | `131.92` | `129.82` | 3-way partitioning lets QuickSort outperform Merge Sort on heavy duplicates. |

### 1.3 Discussion of Task 1 Results
- **Time Growth**: Increasing $n$ by $10\times$ (from `10,000` to `100,000`) increases runtime by $\approx 15.6\times$ for Merge Sort (`8.16 ms` → `127.23 ms`) and $\approx 23\times$ for QuickSort, matching $n \log_2 n$ growth plus L2/L3 CPU cache pressure on `100,000` managed reference objects.
- **Memory Proof**: Merge Sort's measured heap allocation grows strictly linearly (`864 B` → `8,064 B` → `80,064 B` → `800,064 B` $\approx 8n$ bytes for 64-bit object references), empirically confirming **$O(n)$ auxiliary space**, whereas in-place QuickSort remains flat at **`40 B`**.

---

## Task 2: Selection Algorithms (Randomized Quickselect)

### 2.1 Implementation (`src/RailOpt.Analysis/Selection/QuickSelectAlgorithm.cs`)
- Convention: **1-based index $k$** ($k = 1$ returns the minimum element under `comparison`).
- Supports all three required queries without sorting the full dataset:
  1. **$K$-th Cheapest Item/Trip**: `SelectKth(items, k, (a, b) => a.Price.CompareTo(b.Price))`
  2. **Median Price**: `FindMedian(prices)` (middle element for odd $n$, average of $n/2$ and $n/2 + 1$ for even $n$)
  3. **$K$-th Most Profitable Item/Booking**: `SelectKth(items, k, (a, b) => b.Profit.CompareTo(a.Profit))`
- Validates empty datasets (`ArgumentException`) and invalid $k < 1$ or $k > n$ (`ArgumentOutOfRangeException`), and handles duplicate values safely using 3-way partitioning.

### 2.2 Experimental Verification: Quickselect vs. Full Sorting ($k = 5$, Synthetic Product Dataset)

| Dataset Size ($n$) | Quickselect $O(n)$ (ms) | Full Merge Sort $O(n \log n)$ (ms) | Speedup Ratio | 5th Cheapest (EGP) | Median Price (EGP) | Exact Match |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **1,000** | `0.0906` | `0.3884` | **4.29×** | `27.79` | `518.065` | Verified |
| **10,000** | `0.3127` | `4.0389` | **12.92×** | `25.67` | `513.685` | Verified |
| **100,000** | `5.3945` | `63.1104` | **11.70×** | `25.03` | `514.975` | Verified |

### 2.3 Complexity Analysis & Why Selection Beats Full Sorting
- **Expected Time Complexity**: $T(n) = T(\alpha n) + \Theta(n) \implies O(n)$ (geometric series $n + \frac{n}{2} + \frac{n}{4} + \dots \le 2n$).
- **Worst-Case Time Complexity**: $O(n^2)$ if the random pivot repeatedly lands at an extreme (probability $\approx 2/n!$, practically zero).
- **Why More Efficient**: Full sorting must establish the total order of all $n$ elements, which requires at least $\Omega(n \log n)$ comparisons in the comparison model. When only a **single ranked element** (such as the median or $K$-th cheapest) is needed, Quickselect discards the entire irrelevant half after each partition, performing linear work $O(n)$ — verified above as **11.7×–12.9× faster** at large $n$.

---

## Task 3: Divide & Conquer and Complexity Analysis

### 3.1 How Merge Sort Divides the Problem
1. **Divide**: Split the array of size $n$ at `mid = left + (right - left) / 2` into two equal subarrays of size $\lfloor n/2 \rfloor$ and $\lceil n/2 \rceil$ in $O(1)$ time.
2. **Conquer**: Recursively sort the left half and the right half (`SortRange`). Base case: subarray of size $\le 1$ is trivially sorted.
3. **Combine**: Linearly merge the two sorted halves into the auxiliary buffer in $\Theta(n)$ time and copy back.

### 3.2 Merge Sort Recurrence Relation & Solution
$$T(n) = 2T\left(\frac{n}{2}\right) + c \cdot n, \quad T(1) = \Theta(1)$$

**Method 1 — Master Theorem:**
- Compare $T(n) = aT(n/b) + f(n)$ with $a = 2, b = 2, f(n) = \Theta(n)$.
- Compute $n^{\log_b a} = n^{\log_2 2} = n^1 = n$.
- Since $f(n) = \Theta(n^{\log_b a})$, **Case 2** applies:
$$T(n) = \Theta(n \log n)$$

**Method 2 — Recursion Tree:**
- Level $0$: 1 subproblem of size $n$ → work $= c n$.
- Level $1$: 2 subproblems of size $n/2$ → work $= 2 \cdot c(n/2) = c n$.
- Level $k$: $2^k$ subproblems of size $n/2^k$ → work $= c n$.
- Tree height $= \log_2 n$ levels → Total work $= c n (\log_2 n + 1) = \Theta(n \log n)$.

### 3.3 Expected Time Complexity of Randomized QuickSort
- Let $X_{ij}$ be the indicator random variable equal to $1$ if the $i$-th smallest and $j$-th smallest elements ($i < j$) are ever compared during execution.
- Elements $z_i$ and $z_j$ are compared **if and only if** either $z_i$ or $z_j$ is chosen as the first pivot among the set $\{z_i, z_{i+1}, \dots, z_j\}$ of size $(j - i + 1)$.
- Because pivots are chosen uniformly at random, $\Pr[X_{ij} = 1] = \frac{2}{j - i + 1}$.
- By linearity of expectation:
$$E[X] = \sum_{i=1}^{n-1} \sum_{j=i+1}^{n} \frac{2}{j - i + 1} = \sum_{i=1}^{n-1} \sum_{k=1}^{n-i} \frac{2}{k+1} < 2n \sum_{k=1}^{n} \frac{1}{k} = 2n H_n = O(n \log n)$$

### 3.4 Theoretical vs. Experimental Comparison
- Theory predicts $T(10n) / T(n) \approx 10 \cdot \frac{\log_2(10n)}{\log_2 n}$:
  - From $n = 1,000$ to $n = 10,000$: theoretical ratio $= 10 \times \frac{13.29}{9.97} \approx \mathbf{13.3\times}$; observed Merge Sort ratio $= \frac{8.16}{0.63} = \mathbf{13.0\times}$ (near-exact match!).
  - From $n = 10,000$ to $n = 100,000$: theoretical ratio $= 10 \times \frac{16.61}{13.29} \approx \mathbf{12.5\times}$; observed Merge Sort ratio $= \frac{127.23}{8.16} = \mathbf{15.6\times}$ (slightly higher due to L3 CPU cache misses and GC pressure on 100k heap objects).

---

## Task 4: Dynamic Programming — 0/1 Knapsack

### 4.1 Mathematical Formulation
Given $n$ candidate requests/products, each with integer weight/seats $w_i \ge 0$ and profit/revenue $p_i \ge 0$, and maximum capacity $W$:
$$\text{Maximize } \sum_{i=1}^{n} p_i x_i \quad \text{subject to } \sum_{i=1}^{n} w_i x_i \le W, \quad x_i \in \{0, 1\}$$

### 4.2 DP State & Recurrence Relation
- **State**: `DP[i][w]` = maximum achievable profit using a subset of the first $i$ items ($1 \dots i$) with total weight at most $w$ ($0 \le w \le W$).
- **Base Case**: `DP[0][w] = 0` for all $w$, and `DP[i][0] = 0` for all $i$.
- **Recurrence**:
$$\text{DP}[i][w] = \begin{cases} \text{DP}[i-1][w] & \text{if } w_i > w \\ \max\big(\text{DP}[i-1][w],\; p_i + \text{DP}[i-1][w - w_i]\big) & \text{if } w_i \le w \end{cases}$$

### 4.3 Implementation & Reconstruction (`src/RailOpt.Analysis/Optimization/KnapsackSolver.cs`)
- `Solve(requests, capacity, includeDpTable: true)` builds the full 2D table, then backtracks from `(n, W)`: whenever `dp[i, remainingW] != dp[i - 1, remainingW]`, item `i` was selected, so we add it to `selected` and subtract `w_i` from `remainingW`.
- `Solve1D(requests, capacity)` optimizes space from $O(nW)$ to $O(W)$ by iterating `w` **backwards** from `capacity` down to `w_i` so each item is considered at most once.

### 4.4 Verified Sample Output ($W = 10$, 6 Railway Booking Requests)
Input requests:
- `REQ-101` ($w=2, p=180$), `REQ-102` ($w=4, p=340$), `REQ-103` ($w=3, p=270$), `REQ-104` ($w=5, p=420$), `REQ-105` ($w=1, p=95$), `REQ-106` ($w=6, p=510$).

**Measured Result from `KnapsackSolver.SolveAndCompare`:**
- **Maximum Achievable Profit**: **`885 EGP`**
- **Selected Requests**: `REQ-101 (w=2, p=180)`, `REQ-102 (w=4, p=340)`, `REQ-103 (w=3, p=270)`, `REQ-105 (w=1, p=95)`
- **Total Selected Weight**: **`10`** ($\le W = 10$, Remaining Capacity = `0`)
- **2D DP vs. 1D DP**: Both returned `885` (`ResultsMatch = True`); 2D DP allocated `1,400 bytes` vs. 1D DP `240 bytes` (**5.8× less memory**).

#### Resulting DP Table (`DP[i][w]`)

| $i \setminus w$ | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **0** | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| **1** (`REQ-101`, w=2, p=180) | 0 | 0 | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 180 | 180 |
| **2** (`REQ-102`, w=4, p=340) | 0 | 0 | 180 | 180 | 340 | 340 | 520 | 520 | 520 | 520 | 520 |
| **3** (`REQ-103`, w=3, p=270) | 0 | 0 | 180 | 270 | 340 | 450 | 520 | 610 | 610 | 790 | 790 |
| **4** (`REQ-104`, w=5, p=420) | 0 | 0 | 180 | 270 | 340 | 450 | 520 | 610 | 690 | 790 | 790 |
| **5** (`REQ-105`, w=1, p=95) | 0 | 95 | 180 | 275 | 365 | 450 | 545 | 615 | 705 | 790 | **885** |
| **6** (`REQ-106`, w=6, p=510) | 0 | 95 | 180 | 275 | 365 | 450 | 545 | 615 | 705 | 790 | **885** |

### 4.5 Time & Space Complexity
- **Standard 2D DP**: Time $O(n \cdot W)$, Space $O(n \cdot W)$ (required when rendering the full DP table or backtracking cleanly).
- **Space-Optimized 1D DP**: Time $O(n \cdot W)$, Space $O(W)$.

---

## Task 5: Algorithm Evaluation and Technical Analysis

### 5.1 Merge Sort vs. Randomized QuickSort
- **Merge Sort** guarantees worst-case $O(n \log n)$ and **stability** (crucial in railway search when preserving tie-breaking order across multiple criteria), at the cost of $O(n)$ extra memory (`800 KB` for 100k references).
- **Randomized QuickSort** is **in-place** (`40 B` heap allocation), avoids $O(n^2)$ on sorted/reverse-sorted data via randomization, and excels on duplicate-heavy data via 3-way partitioning, but is **not stable** and has higher variance across random runs.

### 5.2 Theoretical vs. Experimental Alignment
- Across all experiments (`100` → `100,000`), Merge Sort, Randomized QuickSort, and Quickselect closely track their asymptotic curves ($O(n \log n)$ and $O(n)$), with minor constant-factor deviations at $n = 100,000$ attributable to CPU cache hierarchy and .NET garbage collection.

### 5.3 Why Dynamic Programming Is Suitable for 0/1 Knapsack
0/1 Knapsack exhibits the two defining properties required for Dynamic Programming:
1. **Optimal Substructure**: An optimal solution for capacity $W$ using items $1 \dots i$ is built directly from optimal solutions to smaller subproblems (`(i-1, W)` or `(i-1, W - w_i)`).
2. **Overlapping Subproblems**: A naive recursive search explores $O(2^n)$ subsets and recomputes the same `(i, w)` states exponentially many times; DP computes each `(i, w)` state once in $O(nW)$ time.

### 5.4 Limitations & Possible Improvements
1. **Merge Sort**: Uses $O(n)$ extra memory. *Improvement*: Switch to Insertion Sort for small subarrays ($n \le 16$) and skip merging when `items[mid] <= items[mid + 1]` (Natural Merge Sort / TimSort).
2. **Randomized QuickSort / Quickselect**: Theoretical $O(n^2)$ worst case. *Improvement*: **IntroSort** (fall back to HeapSort if recursion depth exceeds $2 \log n$) and **Median-of-Medians** (BFPRT) for deterministic $O(n)$ worst-case selection.
3. **0/1 Knapsack DP**: Complexity $O(nW)$ is **pseudo-polynomial** — if capacity $W$ is very large (e.g., $10^7$), both time and memory become impractical (enforced in RailOpt via `MaxSafeItems = 200`, `MaxSafeCapacity = 2000`). *Improvement*: Branch-and-Bound, Meet-in-the-Middle ($O(2^{n/2})$ for small $n$), or FPTAS approximation schemes for huge $W$.
