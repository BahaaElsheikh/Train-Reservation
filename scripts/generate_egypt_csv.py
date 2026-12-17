#!/usr/bin/env python3
"""
RailOpt High-Speed Multiprocessing Dataset Generator (CSV)
Generates Egypt railway stations (North to South), routes, trains, carriages,
seats, trips, schedules, bookings, seat reservations, and tickets with
strictly consistent 1-based IDs and foreign keys.
"""

import argparse
import csv
import multiprocessing as mp
import os
import random
import time
from datetime import datetime, timedelta
from pathlib import Path

# Egypt Railway Stations ordered roughly North -> South
# Format: (Name, Code, City, ApproxKmFromAlexandria)
EGYPT_STATIONS = [
    ("Marsa Matruh", "MTW", "Marsa Matruh", 0.0),
    ("El Alamein", "ALM", "El Alamein", 180.0),
    ("Borg El Arab", "BRG", "Alexandria", 240.0),
    ("Alexandria Misr", "ALX", "Alexandria", 290.0),
    ("Sidi Gaber", "SGB", "Alexandria", 295.0),
    ("Rosetta (Rashid)", "RSD", "Beheira", 345.0),
    ("Kafr El-Dawwar", "KFD", "Beheira", 318.0),
    ("Damanhur", "DMH", "Beheira", 355.0),
    ("Damietta", "DMT", "Damietta", 430.0),
    ("Port Said", "PSD", "Port Said", 470.0),
    ("Kafr El-Sheikh", "KFS", "Kafr El-Sheikh", 390.0),
    ("El-Mahalla El-Kubra", "MHL", "Gharbia", 415.0),
    ("Mansoura", "MNS", "Dakahlia", 440.0),
    ("Tanta", "TNT", "Gharbia", 400.0),
    ("Zagazig", "ZGZ", "Sharqia", 460.0),
    ("Ismailia", "ISM", "Ismailia", 510.0),
    ("Suez", "SUZ", "Suez", 560.0),
    ("Shibin El-Kom", "SHB", "Monufia", 430.0),
    ("Banha", "BNH", "Qalyubia", 445.0),
    ("Qalyub", "QLY", "Qalyubia", 475.0),
    ("Shubra El-Kheima", "SHK", "Qalyubia", 482.0),
    ("Cairo Ramses", "CAI", "Cairo", 490.0),
    ("Giza", "GIZ", "Giza", 505.0),
    ("Badrashin", "BDR", "Giza", 525.0),
    ("El-Wasta", "WST", "Beni Suef", 575.0),
    ("Fayoum", "FYM", "Fayoum", 605.0),
    ("Beni Suef", "BSF", "Beni Suef", 610.0),
    ("Biba", "BBA", "Beni Suef", 632.0),
    ("Maghagha", "MGH", "Minya", 668.0),
    ("Beni Mazar", "BMZ", "Minya", 688.0),
    ("Samalut", "SML", "Minya", 712.0),
    ("Minya", "MNY", "Minya", 738.0),
    ("Abu Qurqas", "ABQ", "Minya", 760.0),
    ("Mallawi", "MLW", "Minya", 785.0),
    ("Dayrut", "DRT", "Asyut", 815.0),
    ("Manfalut", "MNF", "Asyut", 845.0),
    ("Asyut", "ASY", "Asyut", 875.0),
    ("Abu Tig", "ABT", "Asyut", 900.0),
    ("Tima", "TMA", "Sohag", 925.0),
    ("Tahta", "THT", "Sohag", 942.0),
    ("Sohag", "SHG", "Sohag", 972.0),
    ("Girga", "GRG", "Sohag", 1005.0),
    ("El-Balyana", "BLY", "Sohag", 1025.0),
    ("Nag Hammadi", "NGH", "Qena", 1060.0),
    ("Qena", "QNA", "Qena", 1110.0),
    ("Qus", "QUS", "Qena", 1140.0),
    ("Luxor", "LXR", "Luxor", 1175.0),
    ("Esna", "ESN", "Luxor", 1230.0),
    ("Edfu", "EDF", "Aswan", 1280.0),
    ("Kom Ombo", "KMB", "Aswan", 1345.0),
    ("Aswan", "ASW", "Aswan", 1390.0),
    ("High Dam (El-Sadd El-Aali)", "HSD", "Aswan", 1408.0),
]

NUM_CUSTOMERS = 100
PRICE_PER_KM = 0.50


def ensure_dir(path: Path) -> None:
    path.mkdir(parents=True, exist_ok=True)


def generate_stations_and_routes(out_dir: Path, num_routes: int, seed: int):
    rng = random.Random(seed)
    stations_file = out_dir / "stations.csv"
    with open(stations_file, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["Id", "Name", "Code", "City", "IsActive"])
        for idx, (name, code, city, _) in enumerate(EGYPT_STATIONS, start=1):
            w.writerow([idx, name, code, city, 1])

    num_stations = len(EGYPT_STATIONS)
    routes_file = out_dir / "routes.csv"
    route_stations_file = out_dir / "route_stations.csv"

    route_meta = {}  # route_id -> list of (station_id, seq, dist_prev, stop_min, cum_dist)
    rs_id = 1

    with open(routes_file, "w", newline="", encoding="utf-8") as rf, open(
        route_stations_file, "w", newline="", encoding="utf-8"
    ) as rsf:
        rw = csv.writer(rf, lineterminator="\n")
        rsw = csv.writer(rsf, lineterminator="\n")
        rw.writerow(["Id", "Name", "Code", "Description", "IsActive"])
        rsw.writerow(["Id", "RouteId", "StationId", "Sequence", "DistanceFromPreviousKm", "StopDurationMinutes"])

        for route_id in range(1, num_routes + 1):
            # Pick between 4 and 10 distinct stations in North->South or South->North order
            stop_count = rng.randint(4, min(10, num_stations))
            indices = sorted(rng.sample(range(num_stations), stop_count))
            if route_id % 2 == 0:
                indices.reverse()  # South -> North return corridor

            first_name, first_code, _, _ = EGYPT_STATIONS[indices[0]]
            last_name, last_code, _, _ = EGYPT_STATIONS[indices[-1]]
            r_name = f"{first_name} - {last_name} Line {route_id:03d}"
            r_code = f"EG-{first_code}-{last_code}-{route_id:03d}"
            rw.writerow([route_id, r_name, r_code, f"Egypt rail corridor {route_id}", 1])

            stops = []
            cum_dist = 0.0
            for seq, st_idx in enumerate(indices, start=1):
                station_id = st_idx + 1
                if seq == 1:
                    dist_prev = 0.0
                else:
                    prev_km = EGYPT_STATIONS[indices[seq - 2]][3]
                    curr_km = EGYPT_STATIONS[st_idx][3]
                    dist_prev = round(max(12.0, abs(curr_km - prev_km) + rng.uniform(0.0, 8.0)), 2)

                cum_dist = round(cum_dist + dist_prev, 2)
                stop_min = 0 if (seq == 1 or seq == stop_count) else rng.choice([3, 4, 5, 7, 10])
                rsw.writerow([rs_id, route_id, station_id, seq, dist_prev, stop_min])
                rs_id += 1
                stops.append((station_id, seq, dist_prev, stop_min, cum_dist))

            route_meta[route_id] = stops

    return route_meta


def _train_worker(args):
    worker_id, start_train_id, end_train_id, carriages_per_train, seats_per_carriage, out_dir = args
    trains_path = Path(out_dir) / f"trains_p{worker_id}.csv"
    carriages_path = Path(out_dir) / f"train_carriages_p{worker_id}.csv"
    seats_path = Path(out_dir) / f"seats_p{worker_id}.csv"

    carriage_base_id = (start_train_id - 1) * carriages_per_train + 1
    seat_base_id = (start_train_id - 1) * carriages_per_train * seats_per_carriage + 1

    curr_carriage_id = carriage_base_id
    curr_seat_id = seat_base_id

    train_prefixes = ["Nile Express", "Delta Star", "Upper Egypt", "Canal Line", "Oasis Flyer"]

    with open(trains_path, "w", newline="", encoding="utf-8") as tf, open(
        carriages_path, "w", newline="", encoding="utf-8"
    ) as cf, open(seats_path, "w", newline="", encoding="utf-8") as sf:
        tw = csv.writer(tf, lineterminator="\n")
        cw = csv.writer(cf, lineterminator="\n")
        sw = csv.writer(sf, lineterminator="\n")

        for train_id in range(start_train_id, end_train_id + 1):
            t_num = f"EG-{train_id:05d}"
            t_name = f"{train_prefixes[train_id % len(train_prefixes)]} {train_id}"
            tw.writerow([train_id, t_num, t_name, "Generated Egypt Fleet Train", 1])

            global_seat_num = 1
            for c_num in range(1, carriages_per_train + 1):
                cw.writerow([curr_carriage_id, train_id, c_num, seats_per_carriage])
                for s_idx in range(seats_per_carriage):
                    row_num = (s_idx // 4) + 1
                    col_num = (s_idx % 4) + 1
                    seat_type = 2 if (col_num == 1 or col_num == 4) else 3
                    sw.writerow([curr_seat_id, curr_carriage_id, global_seat_num, row_num, col_num, seat_type, 1])
                    curr_seat_id += 1
                    global_seat_num += 1
                curr_carriage_id += 1

    return str(trains_path), str(carriages_path), str(seats_path)


def _trips_and_tickets_worker(args):
    (
        worker_id,
        start_trip_id,
        end_trip_id,
        num_trains,
        num_routes,
        seats_per_train,
        tickets_per_trip_base,
        extra_tickets,
        start_booking_id,
        start_res_id,
        start_sched_id,
        route_meta,
        out_dir,
        seed,
    ) = args

    rng = random.Random(seed + worker_id * 1009)
    out = Path(out_dir)

    trips_path = out / f"train_trips_p{worker_id}.csv"
    sched_path = out / f"trip_schedules_p{worker_id}.csv"
    bookings_path = out / f"bookings_p{worker_id}.csv"
    res_path = out / f"seat_reservations_p{worker_id}.csv"
    tickets_path = out / f"tickets_p{worker_id}.csv"

    base_date = datetime(2026, 12, 17, 5, 0, 0)
    now_str = "2026-12-16 12:00:00"

    curr_sched_id = start_sched_id
    curr_booking_id = start_booking_id
    curr_res_id = start_res_id  # Also used as TicketId (1:1)

    with open(trips_path, "w", newline="", encoding="utf-8") as trf, open(
        sched_path, "w", newline="", encoding="utf-8"
    ) as scf, open(bookings_path, "w", newline="", encoding="utf-8") as bkf, open(
        res_path, "w", newline="", encoding="utf-8"
    ) as rsf, open(tickets_path, "w", newline="", encoding="utf-8") as tkf:

        trw = csv.writer(trf, lineterminator="\n")
        scw = csv.writer(scf, lineterminator="\n")
        bkw = csv.writer(bkf, lineterminator="\n")
        rsw = csv.writer(rsf, lineterminator="\n")
        tkw = csv.writer(tkf, lineterminator="\n")

        for idx, trip_id in enumerate(range(start_trip_id, end_trip_id + 1)):
            train_id = ((trip_id - 1) % num_trains) + 1
            route_id = rng.randint(1, num_routes)
            dep_dt = base_date + timedelta(days=rng.randint(0, 60), minutes=rng.randint(0, 1080))
            speed = rng.choice([80.0, 95.0, 110.0, 120.0])

            trw.writerow([trip_id, train_id, route_id, dep_dt.strftime("%Y-%m-%d %H:%M:%S"), speed, 1, now_str])

            stops = route_meta[route_id]
            curr_time = dep_dt
            for i, (st_id, seq, dist_prev, stop_min, cum_dist) in enumerate(stops):
                if i == 0:
                    arr_str = curr_time.strftime("%Y-%m-%d %H:%M:%S")
                    dep_str = arr_str
                else:
                    travel_min = (dist_prev / speed) * 60.0
                    arr_time = curr_time + timedelta(minutes=travel_min)
                    arr_str = arr_time.strftime("%Y-%m-%d %H:%M:%S")
                    if i == len(stops) - 1:
                        dep_str = ""
                    else:
                        next_dep = arr_time + timedelta(minutes=stop_min)
                        dep_str = next_dep.strftime("%Y-%m-%d %H:%M:%S")
                        curr_time = next_dep

                scw.writerow([curr_sched_id, trip_id, st_id, seq, arr_str, dep_str, stop_min, cum_dist])
                curr_sched_id += 1

            # Generate tickets for this trip
            t_count = tickets_per_trip_base + (1 if idx < extra_tickets else 0)
            if t_count <= 0:
                continue

            # Train's first seat global ID
            train_first_seat_id = (train_id - 1) * seats_per_train + 1
            seat_offset = 0

            # Group tickets into bookings of 1..4 seats
            while seat_offset < t_count:
                group_size = min(rng.randint(1, 4), t_count - seat_offset)
                # Ensure distinct seats within this trip (wrap only if t_count > seats_per_train using non-overlapping segments,
                # here t_count <= seats_per_train so every seat_offset is strictly unique on the trip!)
                src_idx = 0
                dst_idx = len(stops) - 1
                if len(stops) >= 3:
                    src_idx = rng.randint(0, len(stops) - 2)
                    dst_idx = rng.randint(src_idx + 1, len(stops) - 1)

                src_st_id, src_seq, _, _, src_cum = stops[src_idx]
                dst_st_id, dst_seq, _, _, dst_cum = stops[dst_idx]
                journey_km = max(10.0, round(dst_cum - src_cum, 2))
                ticket_price = round(journey_km * PRICE_PER_KM, 2)
                total_price = round(ticket_price * group_size, 2)

                cust_num = rng.randint(1, NUM_CUSTOMERS)
                cust_id = f"CUST-{cust_num:04d}"
                cust_name = f"Egypt Passenger {cust_num}"
                cust_email = f"passenger{cust_num}@railopt.local"
                cust_phone = f"+2010000{cust_num:04d}"
                b_ref = f"RB-{curr_booking_id:09d}"

                bkw.writerow([
                    curr_booking_id,
                    b_ref,
                    cust_id,
                    cust_name,
                    cust_email,
                    cust_phone,
                    trip_id,
                    src_st_id,
                    dst_st_id,
                    src_seq,
                    dst_seq,
                    group_size,
                    total_price,
                    1,
                    now_str,
                    now_str,
                    "",
                ])

                for _ in range(group_size):
                    seat_id = train_first_seat_id + (seat_offset % seats_per_train)
                    rsw.writerow([curr_res_id, curr_booking_id, trip_id, seat_id, src_seq, dst_seq, 1])
                    tkw.writerow([
                        curr_res_id,
                        f"TKT-{curr_res_id:09d}",
                        curr_booking_id,
                        cust_id,
                        trip_id,
                        curr_res_id,
                        seat_id,
                        src_st_id,
                        dst_st_id,
                        ticket_price,
                        1,
                        now_str,
                        "",
                    ])
                    curr_res_id += 1
                    seat_offset += 1

                curr_booking_id += 1

    return curr_booking_id - start_booking_id, curr_res_id - start_res_id


def main():
    parser = argparse.ArgumentParser(description="Generate RailOpt Egypt CSV datasets using multiprocessing.")
    parser.add_argument("--out-dir", default="data/csv", help="Output directory for CSV files")
    parser.add_argument("--routes", type=int, default=100, help="Number of routes (max 10000, default: 100)")
    parser.add_argument("--trains", type=int, default=500, help="Number of trains (max 10000, default: 500)")
    parser.add_argument("--carriages", type=int, default=2, help="Carriages per train (default: 2)")
    parser.add_argument("--seats-per-carriage", type=int, default=60, help="Seats per carriage (default: 60)")
    parser.add_argument("--trips", type=int, default=2000, help="Number of trips (max 10000, default: 2000)")
    parser.add_argument("--tickets", type=int, default=10000, help="Number of tickets (max 10000, default: 10000)")
    parser.add_argument("--workers", type=int, default=max(1, (os.cpu_count() or 4)), help="Worker processes")
    parser.add_argument("--seed", type=int, default=2026, help="Random seed")
    args = parser.parse_args()

    args.routes = min(args.routes, 10000)
    args.trains = min(args.trains, 10000)
    args.trips = min(args.trips, 10000)
    args.tickets = min(args.tickets, 10000)

    t0 = time.perf_counter()
    out_dir = Path(args.out_dir)
    ensure_dir(out_dir)

    # Clean old part files
    for old in out_dir.glob("*.csv"):
        old.unlink()

    print(f"=== RailOpt Multiprocessing CSV Generator ({args.workers} processes) ===")
    print(f"Stations: {len(EGYPT_STATIONS)} | Routes: {args.routes} | Trains: {args.trains:,} | Trips: {args.trips:,} | Tickets: {args.tickets:,}")

    # 1. Stations & Routes
    route_meta = generate_stations_and_routes(out_dir, args.routes, args.seed)
    print(f"[1/3] Generated stations.csv, routes.csv, route_stations.csv ({time.perf_counter() - t0:.2f}s)")

    # 2. Trains, Carriages & Seats in parallel
    seats_per_train = args.carriages * args.seats_per_carriage
    train_tasks = []
    chunk = max(1, args.trains // args.workers)
    for w in range(args.workers):
        s_id = w * chunk + 1
        e_id = args.trains if w == args.workers - 1 else min(args.trains, (w + 1) * chunk)
        if s_id <= e_id:
            train_tasks.append((w, s_id, e_id, args.carriages, args.seats_per_carriage, str(out_dir)))

    with mp.Pool(processes=args.workers) as pool:
        pool.map(_train_worker, train_tasks)
    print(f"[2/3] Generated {args.trains:,} trains, {args.trains * args.carriages:,} carriages, {args.trains * seats_per_train:,} seats ({time.perf_counter() - t0:.2f}s)")

    # 3. Trips, Schedules, Bookings, SeatReservations, Tickets in parallel
    # Pre-calculate exact ID offsets per worker so every chunk has strictly disjoint IDs
    trips_per_worker = max(1, args.trips // args.workers)
    tickets_per_trip_base = args.tickets // args.trips
    global_extra_tickets = args.tickets % args.trips

    # Upper-bound reservation/booking offsets per worker using exact ticket count and max schedule stops (10)
    trip_tasks = []
    next_res_id = 1
    next_booking_id = 1
    next_sched_id = 1
    max_stops_per_trip = 10

    for w in range(args.workers):
        s_trip = w * trips_per_worker + 1
        e_trip = args.trips if w == args.workers - 1 else min(args.trips, (w + 1) * trips_per_worker)
        if s_trip > e_trip:
            continue

        w_trips = e_trip - s_trip + 1
        # Distribute remainder tickets cleanly in worker 0
        w_extra = global_extra_tickets if w == 0 else 0
        w_tickets = w_trips * tickets_per_trip_base + w_extra

        trip_tasks.append((
            w,
            s_trip,
            e_trip,
            args.trains,
            args.routes,
            seats_per_train,
            tickets_per_trip_base,
            w_extra,
            next_booking_id,
            next_res_id,
            next_sched_id,
            route_meta,
            str(out_dir),
            args.seed,
        ))

        next_res_id += w_tickets
        next_booking_id += w_tickets  # At most 1 booking per ticket (disjoint IDs guaranteed)
        next_sched_id += w_trips * max_stops_per_trip

    with mp.Pool(processes=args.workers) as pool:
        pool.map(_trips_and_tickets_worker, trip_tasks)

    elapsed = time.perf_counter() - t0
    print(f"[3/3] Generated {args.trips:,} trips and {args.tickets:,} tickets/reservations in {elapsed:.2f}s")
    print(f"CSV files written to: {out_dir.resolve()}")


if __name__ == "__main__":
    main()
