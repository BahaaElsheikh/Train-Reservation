#!/usr/bin/env python3
"""
RailOpt 10,000 Sequential Passengers Loader
1. Removes any previously generated PAX-% passengers, bookings, reservations, and tickets
   (preserving the original first ~101 accounts: Admin, Demo Customer, CUST-0001..CUST-0100).
2. Generates 10,000 new passengers (PAX-00001..PAX-10000) and books them sequentially
   across existing TrainTrips (Trip 1, 2, 3, ... in order) with valid seats and segments.
3. Bulk-inserts into SQL Server in seconds.
"""

import argparse
import csv
import subprocess
import time
from datetime import datetime, timedelta
from pathlib import Path

FIRST_NAMES = [
    "Ahmed", "Mohamed", "Mahmoud", "Omar", "Youssef", "Karim", "Tarek", "Hassan", "Khaled", "Mostafa",
    "Sara", "Nour", "Mariam", "Salma", "Aya", "Fatma", "Mona", "Heba", "Nadine", "Yasmin",
]
LAST_NAMES = [
    "Hassan", "Ibrahim", "Mansour", "El-Sayed", "Farouk", "Nabil", "Fathy", "Adel", "Samy", "Gamal",
    "Kamel", "Soliman", "Tawfik", "Rashid", "Nasser", "Hamdy", "Ashraf", "Sabry", "Lotfy", "Shawky",
]

PRICE_PER_KM = 0.50


def run_sqlcmd(server: str, database: str, query: str) -> str:
    cmd = [
        "sqlcmd",
        "-S", server,
        "-d", database,
        "-E",
        "-C",
        "-I",
        "-b",
        "-h", "-1",
        "-W",
        "-s", "|",
        "-Q", f"SET NOCOUNT ON; {query}",
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"sqlcmd failed:\nSTDOUT:\n{proc.stdout}\nSTDERR:\n{proc.stderr}")
    return proc.stdout


def main():
    parser = argparse.ArgumentParser(description="Clean PAX-% rows (keep first ~101 accounts) and add 10,000 sequential passengers.")
    parser.add_argument("--passengers", type=int, default=10000, help="Number of passengers to add (default: 10000)")
    parser.add_argument("--server", default=".\\SQLEXPRESS", help="SQL Server instance")
    parser.add_argument("--database", default="RailOptDb", help="Database name")
    parser.add_argument("--out-dir", default="data/csv_10k_pax", help="Temp CSV directory")
    args = parser.parse_args()

    t0 = time.perf_counter()
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    print("[1/4] Cleaning PAX-% records (keeping original first ~101 accounts)...")
    run_sqlcmd(
        args.server,
        args.database,
        """
        DELETE FROM dbo.Tickets WHERE CustomerId LIKE 'PAX-%';
        DELETE FROM dbo.SeatReservations WHERE BookingId IN (SELECT Id FROM dbo.Bookings WHERE CustomerId LIKE 'PAX-%');
        DELETE FROM dbo.Bookings WHERE CustomerId LIKE 'PAX-%';
        DELETE FROM dbo.AspNetUsers WHERE Id LIKE 'PAX-%';

        DECLARE @mb INT = (SELECT ISNULL(MAX(Id), 0) FROM dbo.Bookings);
        DECLARE @mr INT = (SELECT ISNULL(MAX(Id), 0) FROM dbo.SeatReservations);
        DECLARE @mt INT = (SELECT ISNULL(MAX(Id), 0) FROM dbo.Tickets);
        DBCC CHECKIDENT ('dbo.Bookings', RESEED, @mb);
        DBCC CHECKIDENT ('dbo.SeatReservations', RESEED, @mr);
        DBCC CHECKIDENT ('dbo.Tickets', RESEED, @mt);
        """,
    )

    print("[2/4] Loading existing trips, routes, and free seat offsets...")
    max_line = [ln.strip() for ln in run_sqlcmd(
        args.server,
        args.database,
        "SELECT (SELECT ISNULL(MAX(Id), 0) FROM dbo.Bookings), (SELECT ISNULL(MAX(Id), 0) FROM dbo.SeatReservations), (SELECT ISNULL(MAX(Id), 0) FROM dbo.Tickets);",
    ).splitlines() if ln.strip()][0]
    max_b, max_r, max_t = [int(x) for x in max_line.split("|")]

    routes_meta: dict[int, list[tuple[int, int, float]]] = {}
    for ln in run_sqlcmd(args.server, args.database, "SELECT RouteId, StationId, Sequence, DistanceFromPreviousKm FROM dbo.RouteStations ORDER BY RouteId, Sequence;").splitlines():
        if not ln.strip():
            continue
        r_id, st_id, seq, dist = ln.strip().split("|")
        routes_meta.setdefault(int(r_id), []).append((int(st_id), int(seq), float(dist)))
    for r_id, stops in routes_meta.items():
        cum = 0.0
        routes_meta[r_id] = [(st_id, seq, (cum := round(cum + dist, 2))) for st_id, seq, dist in stops]

    train_seats: dict[int, tuple[int, int]] = {}
    for ln in run_sqlcmd(args.server, args.database, "SELECT c.TrainId, MIN(s.Id), COUNT(s.Id) FROM dbo.Seats s INNER JOIN dbo.TrainCarriages c ON s.CarriageId = c.Id WHERE s.IsActive = 1 GROUP BY c.TrainId;").splitlines():
        if not ln.strip():
            continue
        t_id, min_s, cnt = ln.strip().split("|")
        train_seats[int(t_id)] = (int(min_s), int(cnt))

    existing_res: dict[int, int] = {}
    for ln in run_sqlcmd(args.server, args.database, "SELECT TrainTripId, COUNT(*) FROM dbo.SeatReservations WHERE Status = 1 GROUP BY TrainTripId;").splitlines():
        if not ln.strip():
            continue
        tr_id, cnt = ln.strip().split("|")
        existing_res[int(tr_id)] = int(cnt)

    # Fetch trips sequentially ordered by Id ASC
    trips = []
    for ln in run_sqlcmd(args.server, args.database, "SELECT Id, TrainId, RouteId FROM dbo.TrainTrips WHERE Status = 1 ORDER BY Id ASC;").splitlines():
        if not ln.strip():
            continue
        tr_id, t_id, r_id = [int(x) for x in ln.strip().split("|")]
        if t_id not in train_seats or r_id not in routes_meta:
            continue
        min_s, total_s = train_seats[t_id]
        used = existing_res.get(tr_id, 0)
        if total_s - used > 0:
            trips.append([tr_id, r_id, min_s, used, total_s])

    print(f"[3/4] Generating {args.passengers:,} sequential passengers across {len(trips):,} trips...")
    users_path = out_dir / "pax10k_users.csv"
    bookings_path = out_dir / "pax10k_bookings.csv"
    res_path = out_dir / "pax10k_res.csv"
    tickets_path = out_dir / "pax10k_tickets.csv"

    base_created = datetime(2026, 1, 1, 8, 0, 0)
    now_str = "2026-12-17 06:30:00"
    b_id = max_b + 1
    r_id = max_r + 1
    t_id = max_t + 1

    f_len = len(FIRST_NAMES)
    l_len = len(LAST_NAMES)
    n_trips = len(trips)

    with open(users_path, "w", newline="", encoding="utf-8") as uf, open(
        bookings_path, "w", newline="", encoding="utf-8"
    ) as bf, open(res_path, "w", newline="", encoding="utf-8") as rf, open(
        tickets_path, "w", newline="", encoding="utf-8"
    ) as tf:
        uw = csv.writer(uf, lineterminator="\n")
        bw = csv.writer(bf, lineterminator="\n")
        rw = csv.writer(rf, lineterminator="\n")
        tw = csv.writer(tf, lineterminator="\n")

        for i in range(args.passengers):
            pax_num = i + 1
            # Sequential round-robin across trips in ascending TripId order
            trip = trips[i % n_trips]
            while trip[3] >= trip[4]:
                i += 1
                trip = trips[i % n_trips]

            trip_id, route_id, first_seat_id, seat_off, _ = trip
            trip[3] += 1  # increment used seat offset

            stops = routes_meta[route_id]
            src_st, src_seq, src_cum = stops[0]
            dst_st, dst_seq, dst_cum = stops[-1]
            dist_km = max(10.0, round(dst_cum - src_cum, 2))
            price = round(dist_km * PRICE_PER_KM, 2)
            seat_id = first_seat_id + seat_off

            user_id = f"PAX-{pax_num:05d}"
            full_name = f"{FIRST_NAMES[pax_num % f_len]} {LAST_NAMES[(pax_num // f_len) % l_len]}"
            email = f"pax{pax_num}@railopt.eg"
            norm_email = email.upper()
            phone = f"+2011{pax_num:08d}"
            created_str = (base_created + timedelta(days=pax_num % 340, minutes=pax_num % 1440)).strftime("%Y-%m-%d %H:%M:%S")

            uw.writerow([user_id, full_name, created_str, email, norm_email, email, norm_email, 1, "", user_id, user_id, phone, 0, 0, "", 1, 0])
            bw.writerow([b_id, f"RB-S{b_id:09d}", user_id, full_name, email, phone, trip_id, src_st, dst_st, src_seq, dst_seq, 1, price, 1, now_str, now_str, ""])
            rw.writerow([r_id, b_id, trip_id, seat_id, src_seq, dst_seq, 1])
            tw.writerow([t_id, f"TKT-S{t_id:09d}", b_id, user_id, trip_id, r_id, seat_id, src_st, dst_st, price, 1, now_str, ""])

            b_id += 1
            r_id += 1
            t_id += 1

    print("[4/4] Bulk inserting 10,000 passengers into SQL Server...")
    for table, path, keep_id in [
        ("AspNetUsers", users_path, False),
        ("Bookings", bookings_path, True),
        ("SeatReservations", res_path, True),
        ("Tickets", tickets_path, True),
    ]:
        abs_path = str(path.resolve()).replace("'", "''")
        keep = "KEEPIDENTITY," if keep_id else ""
        run_sqlcmd(
            args.server,
            args.database,
            f"""
            BULK INSERT dbo.{table}
            FROM '{abs_path}'
            WITH (FIRSTROW = 1, FIELDTERMINATOR = ',', ROWTERMINATOR = '0x0a', {keep} TABLOCK, BATCHSIZE = 10000, CODEPAGE = '65001');
            """,
        )

    run_sqlcmd(
        args.server,
        args.database,
        """
        DECLARE @mb INT = (SELECT ISNULL(MAX(Id), 0) FROM dbo.Bookings);
        DECLARE @mr INT = (SELECT ISNULL(MAX(Id), 0) FROM dbo.SeatReservations);
        DECLARE @mt INT = (SELECT ISNULL(MAX(Id), 0) FROM dbo.Tickets);
        DBCC CHECKIDENT ('dbo.Bookings', RESEED, @mb);
        DBCC CHECKIDENT ('dbo.SeatReservations', RESEED, @mr);
        DBCC CHECKIDENT ('dbo.Tickets', RESEED, @mt);
        """,
    )

    counts = run_sqlcmd(
        args.server,
        args.database,
        """
        SELECT 'AspNetUsers', COUNT(*) FROM dbo.AspNetUsers
        UNION ALL SELECT 'Bookings', COUNT(*) FROM dbo.Bookings
        UNION ALL SELECT 'SeatReservations', COUNT(*) FROM dbo.SeatReservations
        UNION ALL SELECT 'Tickets', COUNT(*) FROM dbo.Tickets;
        """,
    )
    print("Verification:")
    for ln in counts.splitlines():
        if ln.strip():
            print(" ", ln.strip().replace("|", ": "))
    print(f"=== Completed in {time.perf_counter() - t0:.2f}s ===")


if __name__ == "__main__":
    main()
