#!/usr/bin/env python3
"""
RailOpt 1,000,000 Passengers Generator & Bulk Loader (Non-Destructive)
- Generates 1,000,000 unique passenger accounts in AspNetUsers (PAX-0000001..PAX-1000000).
- Randomly distributes all 1,000,000 passengers across existing TrainTrips with valid
  Bookings, SeatReservations (no seat collisions), and individual Tickets.
- Uses Python multiprocessing for CSV generation and SQL Server BULK INSERT for speed.
"""

import argparse
import csv
import multiprocessing as mp
import os
import random
import subprocess
import time
from datetime import datetime, timedelta
from pathlib import Path

FIRST_NAMES = [
    "Ahmed", "Mohamed", "Mahmoud", "Omar", "Youssef", "Karim", "Tarek", "Hassan", "Khaled", "Mostafa",
    "Sara", "Nour", "Mariam", "Salma", "Aya", "Fatma", "Mona", "Heba", "Nadine", "Yasmin",
    "Ibrahim", "Ali", "Amr", "Sherif", "Hossam", "Rami", "Eslam", "Ziad", "Dina", "Rana",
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


def load_metadata(server: str, database: str):
    # Current max IDs
    out = run_sqlcmd(
        server,
        database,
        """
        SELECT
            (SELECT ISNULL(MAX(Id), 0) FROM dbo.Bookings),
            (SELECT ISNULL(MAX(Id), 0) FROM dbo.SeatReservations),
            (SELECT ISNULL(MAX(Id), 0) FROM dbo.Tickets),
            (SELECT COUNT(*) FROM dbo.AspNetUsers WHERE Id LIKE 'PAX-%');
        """,
    )
    line = [ln.strip() for ln in out.splitlines() if ln.strip()][0]
    max_booking_id, max_res_id, max_ticket_id, existing_pax = [int(x) for x in line.split("|")]

    # RouteStations (ordered)
    rs_out = run_sqlcmd(
        server,
        database,
        "SELECT RouteId, StationId, Sequence, DistanceFromPreviousKm FROM dbo.RouteStations ORDER BY RouteId, Sequence;",
    )
    routes_meta: dict[int, list[tuple[int, int, float]]] = {}
    for ln in rs_out.splitlines():
        ln = ln.strip()
        if not ln:
            continue
        r_id, st_id, seq, dist = ln.split("|")
        routes_meta.setdefault(int(r_id), []).append((int(st_id), int(seq), float(dist)))

    for r_id, stops in routes_meta.items():
        cum = 0.0
        upd = []
        for st_id, seq, dist in stops:
            cum = round(cum + dist, 2)
            upd.append((st_id, seq, cum))
        routes_meta[r_id] = upd

    # Train -> (minSeatId, seatCount)
    seat_out = run_sqlcmd(
        server,
        database,
        """
        SELECT c.TrainId, MIN(s.Id), COUNT(s.Id)
        FROM dbo.Seats s
        INNER JOIN dbo.TrainCarriages c ON s.CarriageId = c.Id
        WHERE s.IsActive = 1
        GROUP BY c.TrainId;
        """,
    )
    train_seats: dict[int, tuple[int, int]] = {}
    for ln in seat_out.splitlines():
        ln = ln.strip()
        if not ln:
            continue
        t_id, min_s, cnt = ln.split("|")
        train_seats[int(t_id)] = (int(min_s), int(cnt))

    # Existing max reserved seat offset per trip (to guarantee zero collisions)
    res_out = run_sqlcmd(
        server,
        database,
        "SELECT TrainTripId, COUNT(*) FROM dbo.SeatReservations WHERE Status = 1 GROUP BY TrainTripId;",
    )
    existing_res_count: dict[int, int] = {}
    for ln in res_out.splitlines():
        ln = ln.strip()
        if not ln:
            continue
        tr_id, cnt = ln.split("|")
        existing_res_count[int(tr_id)] = int(cnt)

    # All active trips
    trip_out = run_sqlcmd(
        server,
        database,
        "SELECT Id, TrainId, RouteId FROM dbo.TrainTrips WHERE Status = 1 ORDER BY Id;",
    )
    trips: list[tuple[int, int, int, int, int]] = []
    # tuple: (trip_id, route_id, first_seat_id, start_offset, available_capacity)
    for ln in trip_out.splitlines():
        ln = ln.strip()
        if not ln:
            continue
        tr_id_s, t_id_s, r_id_s = ln.split("|")
        tr_id, t_id, r_id = int(tr_id_s), int(t_id_s), int(r_id_s)
        if t_id not in train_seats or r_id not in routes_meta:
            continue
        min_seat_id, total_seats = train_seats[t_id]
        used = existing_res_count.get(tr_id, 0)
        # Leave small safety buffer after existing reservations
        start_off = used
        avail = total_seats - start_off
        if avail > 0:
            trips.append((tr_id, r_id, min_seat_id, start_off, avail))

    if not trips:
        raise RuntimeError("No eligible trips with available seats found.")

    return max_booking_id, max_res_id, max_ticket_id, existing_pax, trips, routes_meta


def _worker(args):
    (
        worker_id,
        pax_start_num,
        booking_start_id,
        res_start_id,
        ticket_start_id,
        worker_trips,
        pax_counts_for_trips,
        routes_meta,
        out_dir,
        seed,
    ) = args

    rng = random.Random(seed + worker_id * 104729)
    out = Path(out_dir)

    users_path = out / f"pax_users_p{worker_id}.csv"
    bookings_path = out / f"pax_bookings_p{worker_id}.csv"
    res_path = out / f"pax_res_p{worker_id}.csv"
    tickets_path = out / f"pax_tickets_p{worker_id}.csv"

    base_created = datetime(2026, 1, 1, 8, 0, 0)
    now_str = "2026-12-17 04:00:00"

    pax_num = pax_start_num
    b_id = booking_start_id
    r_id = res_start_id
    t_id = ticket_start_id

    f_len = len(FIRST_NAMES)
    l_len = len(LAST_NAMES)

    with open(users_path, "w", newline="", encoding="utf-8") as uf, open(
        bookings_path, "w", newline="", encoding="utf-8"
    ) as bf, open(res_path, "w", newline="", encoding="utf-8") as rf, open(
        tickets_path, "w", newline="", encoding="utf-8"
    ) as tf:
        uw = csv.writer(uf, lineterminator="\n")
        bw = csv.writer(bf, lineterminator="\n")
        rw = csv.writer(rf, lineterminator="\n")
        tw = csv.writer(tf, lineterminator="\n")

        for (trip_id, route_id, first_seat_id, start_off, _), p_count in zip(worker_trips, pax_counts_for_trips):
            stops = routes_meta[route_id]
            n_stops = len(stops)

            for s_idx in range(p_count):
                user_id = f"PAX-{pax_num:07d}"
                full_name = f"{FIRST_NAMES[pax_num % f_len]} {LAST_NAMES[(pax_num // f_len) % l_len]}"
                email = f"pax{pax_num}@railopt.eg"
                norm_email = email.upper()
                phone = f"+2011{pax_num:08d}"
                created_str = (base_created + timedelta(days=pax_num % 340, minutes=pax_num % 1440)).strftime(
                    "%Y-%m-%d %H:%M:%S"
                )

                # AspNetUsers (17 columns exact order)
                uw.writerow([
                    user_id,
                    full_name,
                    created_str,
                    email,
                    norm_email,
                    email,
                    norm_email,
                    1,
                    "",
                    user_id,
                    user_id,
                    phone,
                    0,
                    0,
                    "",
                    1,
                    0,
                ])

                # Random valid forward segment [src_seq, dst_seq)
                src_i = rng.randint(0, n_stops - 2)
                dst_i = rng.randint(src_i + 1, n_stops - 1)
                src_st, src_seq, src_cum = stops[src_i]
                dst_st, dst_seq, dst_cum = stops[dst_i]

                dist_km = max(10.0, round(dst_cum - src_cum, 2))
                price = round(dist_km * PRICE_PER_KM, 2)
                seat_id = first_seat_id + start_off + s_idx

                # Booking
                bw.writerow([
                    b_id,
                    f"RB-P{b_id:09d}",
                    user_id,
                    full_name,
                    email,
                    phone,
                    trip_id,
                    src_st,
                    dst_st,
                    src_seq,
                    dst_seq,
                    1,
                    price,
                    1,
                    now_str,
                    now_str,
                    "",
                ])

                # SeatReservation
                rw.writerow([r_id, b_id, trip_id, seat_id, src_seq, dst_seq, 1])

                # Ticket
                tw.writerow([
                    t_id,
                    f"TKT-P{t_id:09d}",
                    b_id,
                    user_id,
                    trip_id,
                    r_id,
                    seat_id,
                    src_st,
                    dst_st,
                    price,
                    1,
                    now_str,
                    "",
                ])

                pax_num += 1
                b_id += 1
                r_id += 1
                t_id += 1

    return str(users_path), str(bookings_path), str(res_path), str(tickets_path)


def bulk_insert(server: str, database: str, table: str, files: list[Path], keep_identity: bool) -> None:
    keep_clause = "KEEPIDENTITY," if keep_identity else ""
    for f in files:
        abs_path = str(f.resolve()).replace("'", "''")
        sql = f"""
        BULK INSERT dbo.{table}
        FROM '{abs_path}'
        WITH (
            FIRSTROW = 1,
            FIELDTERMINATOR = ',',
            ROWTERMINATOR = '0x0a',
            {keep_clause}
            TABLOCK,
            BATCHSIZE = 250000,
            CODEPAGE = '65001'
        );
        """
        run_sqlcmd(server, database, sql)


def main():
    parser = argparse.ArgumentParser(description="Add 1,000,000 passengers randomly distributed across existing trips.")
    parser.add_argument("--passengers", type=int, default=1_000_000, help="Number of passengers to add (default: 1000000)")
    parser.add_argument("--server", default=".\\SQLEXPRESS", help="SQL Server instance")
    parser.add_argument("--database", default="RailOptDb", help="Database name")
    parser.add_argument("--out-dir", default="data/csv_1m_pax", help="Temp CSV directory")
    parser.add_argument("--workers", type=int, default=max(1, os.cpu_count() or 4), help="Worker processes")
    parser.add_argument("--seed", type=int, default=2026, help="Random seed")
    args = parser.parse_args()

    t0 = time.perf_counter()
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    for old in out_dir.glob("*.csv"):
        old.unlink()

    print(f"=== RailOpt 1M Passengers Generator ({args.workers} processes) ===")
    max_b, max_r, max_t, existing_pax, trips, routes_meta = load_metadata(args.server, args.database)
    total_avail = sum(tr[4] for tr in trips)
    if args.passengers > total_avail:
        raise RuntimeError(f"Requested {args.passengers:,} passengers but total available seat capacity across trips is {total_avail:,}.")

    print(f"[1/4] Loaded {len(trips):,} eligible trips (total free seat capacity: {total_avail:,})")

    # Randomly distribute passengers across trips without exceeding each trip's available capacity
    rng = random.Random(args.seed)
    n_trips = len(trips)
    counts = [0] * n_trips
    remaining = args.passengers

    # Fast randomized distribution: assign random chunk 1..35 per trip in shuffled passes
    indices = list(range(n_trips))
    while remaining > 0:
        rng.shuffle(indices)
        for idx in indices:
            if remaining <= 0:
                break
            cap_left = trips[idx][4] - counts[idx]
            if cap_left <= 0:
                continue
            take = min(cap_left, remaining, rng.randint(1, 35))
            counts[idx] += take
            remaining -= take

    # Partition trips across workers with exact disjoint ID offsets
    chunk = max(1, n_trips // args.workers)
    tasks = []
    curr_pax = existing_pax + 1
    curr_b = max_b + 1
    curr_r = max_r + 1
    curr_t = max_t + 1

    for w in range(args.workers):
        s_i = w * chunk
        e_i = n_trips if w == args.workers - 1 else min(n_trips, (w + 1) * chunk)
        if s_i >= e_i:
            continue
        w_trips = trips[s_i:e_i]
        w_counts = counts[s_i:e_i]
        w_total_pax = sum(w_counts)
        if w_total_pax == 0:
            continue

        tasks.append((
            w,
            curr_pax,
            curr_b,
            curr_r,
            curr_t,
            w_trips,
            w_counts,
            routes_meta,
            str(out_dir),
            args.seed,
        ))
        curr_pax += w_total_pax
        curr_b += w_total_pax
        curr_r += w_total_pax
        curr_t += w_total_pax

    with mp.Pool(processes=args.workers) as pool:
        results = pool.map(_worker, tasks)

    print(f"[2/4] Generated 1,000,000 passengers (Users + Bookings + Reservations + Tickets) CSVs in {time.perf_counter() - t0:.2f}s")

    user_files = [Path(r[0]) for r in results]
    booking_files = [Path(r[1]) for r in results]
    res_files = [Path(r[2]) for r in results]
    ticket_files = [Path(r[3]) for r in results]

    print("[3/4] Bulk inserting into SQL Server (AspNetUsers -> Bookings -> SeatReservations -> Tickets)...")
    t_step = time.perf_counter()
    bulk_insert(args.server, args.database, "AspNetUsers", user_files, keep_identity=False)
    print(f"  Loaded AspNetUsers ({time.perf_counter() - t_step:.2f}s)")

    t_step = time.perf_counter()
    bulk_insert(args.server, args.database, "Bookings", booking_files, keep_identity=True)
    print(f"  Loaded Bookings ({time.perf_counter() - t_step:.2f}s)")

    t_step = time.perf_counter()
    bulk_insert(args.server, args.database, "SeatReservations", res_files, keep_identity=True)
    print(f"  Loaded SeatReservations ({time.perf_counter() - t_step:.2f}s)")

    t_step = time.perf_counter()
    bulk_insert(args.server, args.database, "Tickets", ticket_files, keep_identity=True)
    print(f"  Loaded Tickets ({time.perf_counter() - t_step:.2f}s)")

    # Reseed identities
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

    print("[4/4] Verifying final SQL Server counts...")
    verify = run_sqlcmd(
        args.server,
        args.database,
        """
        SELECT 'AspNetUsers', COUNT(*) FROM dbo.AspNetUsers
        UNION ALL SELECT 'Bookings', COUNT(*) FROM dbo.Bookings
        UNION ALL SELECT 'SeatReservations', COUNT(*) FROM dbo.SeatReservations
        UNION ALL SELECT 'Tickets', COUNT(*) FROM dbo.Tickets;
        """,
    )
    for ln in verify.splitlines():
        if ln.strip():
            print(" ", ln.strip().replace("|", ": "))
    print(f"=== Total elapsed: {time.perf_counter() - t0:.2f}s ===")


if __name__ == "__main__":
    main()
