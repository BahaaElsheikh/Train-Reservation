#!/usr/bin/env python3
"""
RailOpt Presentation Showcase Seeder (Idempotent & Non-Destructive)
Adds 3 high-density Egypt demo corridors with 19 trips on TODAY and TOMORROW
and rich staggered segment-based seat reservations (~70-85 seats per trip)
so every single feature (Search, Sorting, First-K, Segment Reuse, Boarding/Alighting Simulation)
shines in one single demo run.
"""

import subprocess
import sys
import tempfile
from datetime import datetime, timedelta
from pathlib import Path


def run_sql(server: str, database: str, query: str) -> str:
    with tempfile.NamedTemporaryFile("w", suffix=".sql", delete=False, encoding="utf-8") as tf:
        tf.write(f"SET NOCOUNT ON;\n{query}\n")
        sql_path = tf.name
    try:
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
            "-i", sql_path,
        ]
        proc = subprocess.run(cmd, capture_output=True, text=True)
        if proc.returncode != 0:
            raise RuntimeError(f"sqlcmd failed:\nSTDOUT:\n{proc.stdout}\nSTDERR:\n{proc.stderr}")
        return proc.stdout
    finally:
        Path(sql_path).unlink(missing_ok=True)


def main():
    server = ".\\SQLEXPRESS"
    database = "RailOptDb"

    # Fetch station IDs by code
    st_out = run_sql(server, database, "SELECT Code, Id FROM dbo.Stations;")
    st_map = {}
    for ln in st_out.splitlines():
        if "|" in ln:
            c, i = ln.strip().split("|")
            st_map[c.strip().upper()] = int(i.strip())

    # Fetch a customer ID for demo bookings
    cust_out = run_sql(server, database, "SELECT TOP 1 Id, FullName, Email, ISNULL(PhoneNumber, '+201000000001') FROM dbo.AspNetUsers ORDER BY Id;")
    cust_parts = [ln.strip() for ln in cust_out.splitlines() if "|" in ln][0].split("|")
    cust_id, cust_name, cust_email, cust_phone = [p.strip() for p in cust_parts]

    # Fetch 10 active trains with >= 100 seats
    tr_out = run_sql(
        server,
        database,
        """
        SELECT TOP 10 t.Id, MIN(s.Id), COUNT(s.Id)
        FROM dbo.Trains t
        INNER JOIN dbo.TrainCarriages c ON c.TrainId = t.Id
        INNER JOIN dbo.Seats s ON s.CarriageId = c.Id
        WHERE t.IsActive = 1 AND s.IsActive = 1
        GROUP BY t.Id
        HAVING COUNT(s.Id) >= 100
        ORDER BY t.Id;
        """,
    )
    trains = []
    for ln in tr_out.splitlines():
        if "|" in ln:
            tid, min_s, cnt = [int(x.strip()) for x in ln.strip().split("|")]
            trains.append((tid, min_s, cnt))

    if len(trains) < 5:
        raise RuntimeError("Need at least 5 active trains with >= 100 seats.")

    # Clean any previous DEMO-SHOWCASE routes/trips to make script 100% idempotent
    run_sql(
        server,
        database,
        """
        DELETE FROM dbo.Tickets WHERE BookingId IN (SELECT Id FROM dbo.Bookings WHERE BookingReference LIKE 'RB-SHOW-%');
        DELETE FROM dbo.SeatReservations WHERE BookingId IN (SELECT Id FROM dbo.Bookings WHERE BookingReference LIKE 'RB-SHOW-%');
        DELETE FROM dbo.Bookings WHERE BookingReference LIKE 'RB-SHOW-%';
        DELETE FROM dbo.TripSchedules WHERE TrainTripId IN (SELECT Id FROM dbo.TrainTrips WHERE RouteId IN (SELECT Id FROM dbo.Routes WHERE Code LIKE 'DEMO-%'));
        DELETE FROM dbo.TrainTrips WHERE RouteId IN (SELECT Id FROM dbo.Routes WHERE Code LIKE 'DEMO-%');
        DELETE FROM dbo.RouteStations WHERE RouteId IN (SELECT Id FROM dbo.Routes WHERE Code LIKE 'DEMO-%');
        DELETE FROM dbo.Routes WHERE Code LIKE 'DEMO-%';
        """,
    )

    # Define 3 showcase corridors: (Code, Name, [(StationCode, DistFromPrevKm, StopMin), ...])
    corridors = [
        (
            "DEMO-CAI-ALX",
            "Cairo - Alexandria Showcase Express",
            [("CAI", 0, 0), ("BNH", 45, 4), ("TNT", 42, 6), ("DMH", 61, 4), ("ALX", 60, 0)],
        ),
        (
            "DEMO-CAI-LXR",
            "Cairo - Luxor Nile Valley Showcase",
            [("CAI", 0, 0), ("GIZ", 18, 4), ("BSF", 105, 5), ("MNY", 122, 6), ("ASY", 130, 7), ("LXR", 295, 0)],
        ),
        (
            "DEMO-ALX-ASW",
            "Alexandria - Aswan Grand Egypt Line",
            [("ALX", 0, 0), ("TNT", 120, 5), ("CAI", 90, 8), ("MNY", 245, 6), ("ASY", 130, 6), ("LXR", 295, 7), ("ASW", 215, 0)],
        ),
    ]

    today = datetime.now().replace(hour=0, minute=0, second=0, microsecond=0)
    tomorrow = today + timedelta(days=1)

    total_trips_created = 0
    total_reservations_created = 0
    ref_seq = 1

    for c_idx, (r_code, r_name, stops) in enumerate(corridors):
        # Insert Route
        r_id_out = run_sql(
            server,
            database,
            f"INSERT INTO dbo.Routes (Name, Code, Description, IsActive) OUTPUT INSERTED.Id VALUES ('{r_name}', '{r_code}', 'High-density presentation demo corridor', 1);",
        )
        route_id = int([ln.strip() for ln in r_id_out.splitlines() if ln.strip()][0])

        # Insert RouteStations
        cum_km = 0.0
        stop_rows = []
        for seq, (sc, dist, stop_m) in enumerate(stops, start=1):
            st_id = st_map[sc]
            cum_km += dist
            stop_rows.append((seq, st_id, sc, dist, stop_m, cum_km))
            run_sql(
                server,
                database,
                f"INSERT INTO dbo.RouteStations (RouteId, StationId, Sequence, DistanceFromPreviousKm, StopDurationMinutes) VALUES ({route_id}, {st_id}, {seq}, {dist}, {stop_m});",
            )

        # Schedule multiple trips on BOTH today and tomorrow with varied times & speeds
        trip_specs = [
            (today, 7, 0, 140),
            (today, 9, 30, 110),
            (today, 12, 15, 90),
            (today, 15, 0, 125),
            (tomorrow, 7, 30, 135),
            (tomorrow, 10, 0, 105),
            (tomorrow, 13, 30, 95),
            (tomorrow, 16, 45, 120),
        ]
        if c_idx == 1:
            trip_specs = trip_specs[:6]
        elif c_idx == 2:
            trip_specs = trip_specs[:5]

        n_stops = len(stop_rows)

        for t_idx, (day_dt, hr, mn, speed) in enumerate(trip_specs):
            train_id, first_seat_id, total_seats = trains[(c_idx * 3 + t_idx) % len(trains)]
            dep_dt = day_dt + timedelta(hours=hr, minutes=mn)
            dep_str = dep_dt.strftime("%Y-%m-%d %H:%M:%S")

            tid_out = run_sql(
                server,
                database,
                f"INSERT INTO dbo.TrainTrips (TrainId, RouteId, DepartureDateTime, BaseSpeedKmh, Status, CreatedAt) OUTPUT INSERTED.Id VALUES ({train_id}, {route_id}, '{dep_str}', {speed}, 1, GETUTCDATE());",
            )
            trip_id = int([ln.strip() for ln in tid_out.splitlines() if ln.strip()][0])
            total_trips_created += 1

            # Insert TripSchedules
            curr_time = dep_dt
            sched_sqls = []
            for i, (seq, st_id, sc, dist, stop_m, c_km) in enumerate(stop_rows):
                if i == 0:
                    arr_s = curr_time.strftime("%Y-%m-%d %H:%M:%S")
                    dep_s = f"'{arr_s}'"
                else:
                    arr_time = curr_time + timedelta(minutes=(dist / speed) * 60.0)
                    arr_s = arr_time.strftime("%Y-%m-%d %H:%M:%S")
                    if i == n_stops - 1:
                        dep_s = "NULL"
                    else:
                        next_dep = arr_time + timedelta(minutes=stop_m)
                        dep_s = f"'{next_dep.strftime('%Y-%m-%d %H:%M:%S')}'"
                        curr_time = next_dep
                sched_sqls.append(
                    f"INSERT INTO dbo.TripSchedules (TrainTripId, StationId, Sequence, ArrivalDateTime, DepartureDateTime, StopDurationMinutes, CumulativeDistanceKm) VALUES ({trip_id}, {st_id}, {seq}, '{arr_s}', {dep_s}, {stop_m}, {c_km});"
                )
            run_sql(server, database, "\n".join(sched_sqls))

            # Staggered Segment Bookings: demonstrate boarding, alighting, AND seat reuse!
            # Each tuple: (start_seq, end_seq, seat_offset_start, seat_count)
            # Notice how Seats 0..15 are reused on [1,2) and [2,4), and Seats 16..31 are reused on [1,3) and [3,n_stops)!
            mid_seq = min(3, n_stops - 1)
            late_seq = min(4, n_stops)
            segment_groups = [
                (1, 2, 0, 16),                 # Board Stop 1 -> Alight Stop 2
                (2, late_seq, 0, 16),          # REUSE same seats 0..15 from Stop 2 -> Stop 4!
                (1, mid_seq, 16, 16),          # Board Stop 1 -> Alight Stop 3
                (mid_seq, n_stops, 16, 16),    # REUSE same seats 16..31 from Stop 3 -> Final!
                (2, n_stops, 32, 18),          # Upcoming at Stop 1 -> Board at Stop 2 -> Final!
                (mid_seq, n_stops, 50, 14),    # Upcoming until Stop 3 -> Board at Stop 3 -> Final!
                (1, n_stops, 64, 12 + (t_idx % 8)),  # Full corridor passengers (varied count for Sorting!)
            ]

            batch_sql = []
            for s_seq, e_seq, offset_start, count in segment_groups:
                if s_seq >= e_seq or offset_start + count > total_seats:
                    continue
                src_row = stop_rows[s_seq - 1]
                dst_row = stop_rows[e_seq - 1]
                dist_km = max(10.0, dst_row[5] - src_row[5])
                unit_price = round(dist_km * 0.50, 2)
                total_price = round(unit_price * count, 2)
                b_ref = f"RB-SHOW-{ref_seq:05d}"
                ref_seq += 1

                batch_sql.append(f"""
                DECLARE @bid_{ref_seq} INT;
                INSERT INTO dbo.Bookings (BookingReference, CustomerId, CustomerNameSnapshot, CustomerEmailSnapshot, CustomerPhoneSnapshot, TrainTripId, SourceStationId, DestinationStationId, SourceSequence, DestinationSequence, NumberOfSeats, TotalPrice, Status, CreatedAt, UpdatedAt)
                VALUES ('{b_ref}', '{cust_id}', '{cust_name}', '{cust_email}', '{cust_phone}', {trip_id}, {src_row[1]}, {dst_row[1]}, {s_seq}, {e_seq}, {count}, {total_price}, 1, GETUTCDATE(), GETUTCDATE());
                SET @bid_{ref_seq} = SCOPE_IDENTITY();
                """)

                for k in range(count):
                    seat_id = first_seat_id + offset_start + k
                    t_num = f"TKT-SHOW-{ref_seq:05d}-{k+1:02d}"
                    batch_sql.append(f"""
                    INSERT INTO dbo.SeatReservations (BookingId, TrainTripId, SeatId, StartSequence, EndSequence, Status)
                    VALUES (@bid_{ref_seq}, {trip_id}, {seat_id}, {s_seq}, {e_seq}, 1);
                    INSERT INTO dbo.Tickets (TicketNumber, BookingId, CustomerId, TrainTripId, SeatReservationId, SeatId, SourceStationId, DestinationStationId, Price, Status, IssuedAt)
                    VALUES ('{t_num}', @bid_{ref_seq}, '{cust_id}', {trip_id}, SCOPE_IDENTITY(), {seat_id}, {src_row[1]}, {dst_row[1]}, {unit_price}, 1, GETUTCDATE());
                    """)
                    total_reservations_created += 1

            run_sql(server, database, "\n".join(batch_sql))

    print(f"=== Presentation Showcase Seeded Successfully ===")
    print(f"Corridors Created: 3 (DEMO-CAI-ALX, DEMO-CAI-LXR, DEMO-ALX-ASW)")
    print(f"Trips Created (Today {today.strftime('%Y-%m-%d')} & Tomorrow {tomorrow.strftime('%Y-%m-%d')}): {total_trips_created}")
    print(f"Segment Seat Reservations & Tickets Created: {total_reservations_created}")


if __name__ == "__main__":
    main()
