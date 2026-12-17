#!/usr/bin/env python3
"""
RailOpt 50k Trips Generator & Bulk Loader (Non-Destructive)
- Reads existing Routes, RouteStations, and Trains from SQL Server.
- Distributes 50,000 new TrainTrips evenly across ALL routes (and therefore all stations).
- Generates matching TripSchedules in parallel using multiprocessing.
- Bulk-inserts directly into SQL Server without deleting existing data.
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


def run_sqlcmd_query(server: str, database: str, query: str) -> str:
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


def load_existing_metadata(server: str, database: str):
    # Max IDs
    max_out = run_sqlcmd_query(
        server,
        database,
        "SELECT ISNULL(MAX(Id), 0), (SELECT ISNULL(MAX(Id), 0) FROM dbo.TripSchedules) FROM dbo.TrainTrips;",
    )
    max_line = [ln.strip() for ln in max_out.splitlines() if ln.strip()][0]
    max_trip_id, max_sched_id = [int(x) for x in max_line.split("|")]

    # Active Train IDs
    train_out = run_sqlcmd_query(server, database, "SELECT Id FROM dbo.Trains WHERE IsActive = 1 ORDER BY Id;")
    train_ids = [int(ln.strip()) for ln in train_out.splitlines() if ln.strip()]
    if not train_ids:
        raise RuntimeError("No active trains found in dbo.Trains.")

    # Active Routes and their ordered RouteStations
    rs_out = run_sqlcmd_query(
        server,
        database,
        """
        SELECT rs.RouteId, rs.StationId, rs.Sequence, rs.DistanceFromPreviousKm, rs.StopDurationMinutes
        FROM dbo.RouteStations rs
        INNER JOIN dbo.Routes r ON rs.RouteId = r.Id
        WHERE r.IsActive = 1
        ORDER BY rs.RouteId, rs.Sequence;
        """,
    )
    routes_meta: dict[int, list[tuple[int, int, float, int, float]]] = {}
    for ln in rs_out.splitlines():
        ln = ln.strip()
        if not ln:
            continue
        parts = ln.split("|")
        r_id = int(parts[0])
        st_id = int(parts[1])
        seq = int(parts[2])
        dist = float(parts[3])
        stop_min = int(parts[4])
        routes_meta.setdefault(r_id, []).append((st_id, seq, dist, stop_min, 0.0))

    # Compute cumulative distance per route
    for r_id, stops in routes_meta.items():
        cum = 0.0
        updated = []
        for st_id, seq, dist, stop_min, _ in stops:
            cum = round(cum + dist, 2)
            updated.append((st_id, seq, dist, stop_min, cum))
        routes_meta[r_id] = updated

    route_ids = sorted(routes_meta.keys())
    if not route_ids:
        raise RuntimeError("No active routes with RouteStations found.")

    return max_trip_id, max_sched_id, train_ids, route_ids, routes_meta


def _generate_worker(args):
    (
        worker_id,
        start_trip_id,
        count,
        start_sched_id,
        global_offset,
        train_ids,
        route_ids,
        routes_meta,
        days_span,
        out_dir,
        seed,
    ) = args

    rng = random.Random(seed + worker_id * 7919)
    out = Path(out_dir)
    trips_file = out / f"add_trips_p{worker_id}.csv"
    sched_file = out / f"add_schedules_p{worker_id}.csv"

    base_day = datetime.now().replace(hour=5, minute=0, second=0, microsecond=0)
    now_str = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S")
    speeds = [80.0, 95.0, 110.0, 120.0, 130.0]

    num_routes = len(route_ids)
    num_trains = len(train_ids)

    curr_sched_id = start_sched_id
    generated_scheds = 0

    with open(trips_file, "w", newline="", encoding="utf-8") as tf, open(
        sched_file, "w", newline="", encoding="utf-8"
    ) as sf:
        tw = csv.writer(tf, lineterminator="\n")
        sw = csv.writer(sf, lineterminator="\n")

        for i in range(count):
            trip_id = start_trip_id + i
            seq_idx = global_offset + i

            # Round-robin across ALL routes so every route & station gets balanced coverage
            route_id = route_ids[seq_idx % num_routes]
            train_id = train_ids[seq_idx % num_trains]

            day_offset = (seq_idx // num_routes) % days_span
            dep_dt = base_day + timedelta(days=day_offset, minutes=rng.randint(0, 1080))
            speed = speeds[seq_idx % len(speeds)]

            tw.writerow([trip_id, train_id, route_id, dep_dt.strftime("%Y-%m-%d %H:%M:%S"), speed, 1, now_str])

            stops = routes_meta[route_id]
            curr_time = dep_dt
            for s_idx, (st_id, seq, dist_prev, stop_min, cum_dist) in enumerate(stops):
                if s_idx == 0:
                    arr_str = curr_time.strftime("%Y-%m-%d %H:%M:%S")
                    dep_str = arr_str
                else:
                    travel_min = (dist_prev / speed) * 60.0
                    arr_time = curr_time + timedelta(minutes=travel_min)
                    arr_str = arr_time.strftime("%Y-%m-%d %H:%M:%S")
                    if s_idx == len(stops) - 1:
                        dep_str = ""
                    else:
                        next_dep = arr_time + timedelta(minutes=stop_min)
                        dep_str = next_dep.strftime("%Y-%m-%d %H:%M:%S")
                        curr_time = next_dep

                sw.writerow([curr_sched_id, trip_id, st_id, seq, arr_str, dep_str, stop_min, cum_dist])
                curr_sched_id += 1
                generated_scheds += 1

    return str(trips_file), str(sched_file), generated_scheds


def bulk_insert(server: str, database: str, table: str, files: list[Path]) -> None:
    for f in files:
        abs_path = str(f.resolve()).replace("'", "''")
        sql = f"""
        BULK INSERT dbo.{table}
        FROM '{abs_path}'
        WITH (
            FIRSTROW = 1,
            FIELDTERMINATOR = ',',
            ROWTERMINATOR = '0x0a',
            KEEPIDENTITY,
            TABLOCK,
            BATCHSIZE = 250000,
            CODEPAGE = '65001'
        );
        """
        run_sqlcmd_query(server, database, sql)


def main():
    parser = argparse.ArgumentParser(description="Add 50,000 trips distributed evenly across all Egypt routes & stations.")
    parser.add_argument("--trips", type=int, default=50000, help="Number of trips to add (default: 50000)")
    parser.add_argument("--days", type=int, default=60, help="Spread departures across N days starting today (default: 60)")
    parser.add_argument("--server", default=".\\SQLEXPRESS", help="SQL Server instance")
    parser.add_argument("--database", default="RailOptDb", help="Database name")
    parser.add_argument("--out-dir", default="data/csv_50k_trips", help="Temp CSV directory")
    parser.add_argument("--workers", type=int, default=max(1, os.cpu_count() or 4), help="Worker processes")
    parser.add_argument("--seed", type=int, default=2026, help="Random seed")
    args = parser.parse_args()

    t0 = time.perf_counter()
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    for old in out_dir.glob("*.csv"):
        old.unlink()

    print(f"=== RailOpt 50k Trips Generator ({args.workers} processes) ===")
    max_trip_id, max_sched_id, train_ids, route_ids, routes_meta = load_existing_metadata(args.server, args.database)
    max_stops = max(len(v) for v in routes_meta.values())
    print(f"[1/3] Loaded {len(route_ids)} routes, {len(train_ids)} trains (current max TripId={max_trip_id}, SchedId={max_sched_id})")

    # Split trips across workers with disjoint schedule ID ranges
    chunk = args.trips // args.workers
    rem = args.trips % args.workers
    tasks = []
    curr_trip = max_trip_id + 1
    curr_sched = max_sched_id + 1
    global_offset = 0

    for w in range(args.workers):
        w_count = chunk + (1 if w < rem else 0)
        if w_count <= 0:
            continue
        tasks.append((
            w,
            curr_trip,
            w_count,
            curr_sched,
            global_offset,
            train_ids,
            route_ids,
            routes_meta,
            args.days,
            str(out_dir),
            args.seed,
        ))
        curr_trip += w_count
        curr_sched += w_count * max_stops
        global_offset += w_count

    with mp.Pool(processes=args.workers) as pool:
        results = pool.map(_generate_worker, tasks)

    total_scheds = sum(r[2] for r in results)
    print(f"[2/3] Generated {args.trips:,} trips and {total_scheds:,} schedules in {time.perf_counter() - t0:.2f}s")

    trip_files = [Path(r[0]) for r in results]
    sched_files = [Path(r[1]) for r in results]

    t_load = time.perf_counter()
    bulk_insert(args.server, args.database, "TrainTrips", trip_files)
    bulk_insert(args.server, args.database, "TripSchedules", sched_files)

    # Reseed identities to current max
    run_sqlcmd_query(
        args.server,
        args.database,
        """
        DECLARE @mt INT = (SELECT ISNULL(MAX(Id), 0) FROM dbo.TrainTrips);
        DECLARE @ms INT = (SELECT ISNULL(MAX(Id), 0) FROM dbo.TripSchedules);
        DBCC CHECKIDENT ('dbo.TrainTrips', RESEED, @mt);
        DBCC CHECKIDENT ('dbo.TripSchedules', RESEED, @ms);
        """,
    )

    counts = run_sqlcmd_query(
        args.server,
        args.database,
        """
        SELECT 'TrainTrips', COUNT(*) FROM dbo.TrainTrips
        UNION ALL SELECT 'TripSchedules', COUNT(*) FROM dbo.TripSchedules
        UNION ALL SELECT 'DistinctRoutesUsed', COUNT(DISTINCT RouteId) FROM dbo.TrainTrips
        UNION ALL SELECT 'DistinctStationsScheduled', COUNT(DISTINCT StationId) FROM dbo.TripSchedules;
        """,
    )
    print(f"[3/3] Bulk inserted into SQL Server in {time.perf_counter() - t_load:.2f}s")
    print("Verification:")
    for ln in counts.splitlines():
        if ln.strip():
            print(" ", ln.strip().replace("|", ": "))
    print(f"=== Total elapsed: {time.perf_counter() - t0:.2f}s ===")


if __name__ == "__main__":
    main()
