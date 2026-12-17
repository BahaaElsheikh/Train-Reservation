#!/usr/bin/env python3
"""
RailOpt SQL Server Bulk CSV Loader
1. Deletes all existing railway & booking data in FK-safe order.
2. Reseeds IDENTITY columns to 0 (so inserted IDs start cleanly at 1).
3. Ensures synthetic customer rows (CUST-0001..CUST-0100) exist in AspNetUsers.
4. Loads all generated CSV files via SQL Server BULK INSERT (KEEPIDENTITY, TABLOCK).
"""

import argparse
import subprocess
import time
from pathlib import Path


def run_sqlcmd(server: str, database: str, query: str) -> None:
    cmd = [
        "sqlcmd",
        "-S", server,
        "-d", database,
        "-E",  # Trusted Windows Authentication
        "-C",  # TrustServerCertificate
        "-I",  # Enable QUOTED_IDENTIFIER for filtered indexes
        "-b",  # Abort on error
        "-Q", query,
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        raise RuntimeError(
            f"sqlcmd failed (exit {proc.returncode}):\nSTDOUT:\n{proc.stdout}\nSTDERR:\n{proc.stderr}\nQUERY:\n{query}"
        )


def clear_database(server: str, database: str) -> None:
    print("[1/4] Clearing existing railway & booking data and reseeding IDENTITY to 0...")
    sql = """
    SET NOCOUNT ON;
    DELETE FROM dbo.Tickets;
    DELETE FROM dbo.SeatReservations;
    DELETE FROM dbo.Bookings;
    DELETE FROM dbo.TripSchedules;
    DELETE FROM dbo.TrainTrips;
    DELETE FROM dbo.Seats;
    DELETE FROM dbo.TrainCarriages;
    DELETE FROM dbo.Trains;
    DELETE FROM dbo.RouteStations;
    DELETE FROM dbo.Routes;
    DELETE FROM dbo.Stations;

    DBCC CHECKIDENT ('dbo.Tickets', RESEED, 0);
    DBCC CHECKIDENT ('dbo.SeatReservations', RESEED, 0);
    DBCC CHECKIDENT ('dbo.Bookings', RESEED, 0);
    DBCC CHECKIDENT ('dbo.TripSchedules', RESEED, 0);
    DBCC CHECKIDENT ('dbo.TrainTrips', RESEED, 0);
    DBCC CHECKIDENT ('dbo.Seats', RESEED, 0);
    DBCC CHECKIDENT ('dbo.TrainCarriages', RESEED, 0);
    DBCC CHECKIDENT ('dbo.Trains', RESEED, 0);
    DBCC CHECKIDENT ('dbo.RouteStations', RESEED, 0);
    DBCC CHECKIDENT ('dbo.Routes', RESEED, 0);
    DBCC CHECKIDENT ('dbo.Stations', RESEED, 0);
    """
    run_sqlcmd(server, database, sql)
    print("OK: Database cleared and IDENTITY reseeded.")


def ensure_synthetic_customers(server: str, database: str, count: int = 100) -> None:
    print(f"[2/4] Ensuring {count} synthetic customer accounts exist in AspNetUsers...")
    sql = f"""
    SET NOCOUNT ON;
    DECLARE @i INT = 1;
    WHILE @i <= {count}
    BEGIN
        DECLARE @id NVARCHAR(450) = 'CUST-' + RIGHT('0000' + CAST(@i AS VARCHAR(10)), 4);
        DECLARE @email NVARCHAR(256) = 'passenger' + CAST(@i AS VARCHAR(10)) + '@railopt.local';
        IF NOT EXISTS (SELECT 1 FROM dbo.AspNetUsers WHERE Id = @id)
           AND NOT EXISTS (SELECT 1 FROM dbo.AspNetUsers WHERE Email = @email)
        BEGIN
            INSERT INTO dbo.AspNetUsers (
                Id, FullName, CreatedAt, UserName, NormalizedUserName, Email, NormalizedEmail,
                EmailConfirmed, PasswordHash, SecurityStamp, ConcurrencyStamp, PhoneNumber,
                PhoneNumberConfirmed, TwoFactorEnabled, LockoutEnabled, AccessFailedCount
            )
            VALUES (
                @id,
                'Egypt Passenger ' + CAST(@i AS VARCHAR(10)),
                GETUTCDATE(),
                @email,
                UPPER(@email),
                @email,
                UPPER(@email),
                1,
                NULL,
                NEWID(),
                NEWID(),
                '+2010000' + RIGHT('0000' + CAST(@i AS VARCHAR(10)), 4),
                0, 0, 1, 0
            );
        END
        SET @i = @i + 1;
    END
    """
    run_sqlcmd(server, database, sql)
    print("OK: Synthetic customers verified.")


def bulk_insert_files(server: str, database: str, table: str, files: list[Path], has_header: bool) -> None:
    first_row = 2 if has_header else 1
    for f in files:
        abs_path = str(f.resolve()).replace("'", "''")
        sql = f"""
        BULK INSERT dbo.{table}
        FROM '{abs_path}'
        WITH (
            FIRSTROW = {first_row},
            FIELDTERMINATOR = ',',
            ROWTERMINATOR = '0x0a',
            KEEPIDENTITY,
            TABLOCK,
            BATCHSIZE = 250000,
            CODEPAGE = '65001'
        );
        """
        run_sqlcmd(server, database, sql)


def main():
    parser = argparse.ArgumentParser(description="Bulk load RailOpt CSV files into SQL Server.")
    parser.add_argument("--csv-dir", default="data/csv", help="Directory containing generated CSV files")
    parser.add_argument("--server", default=".\\SQLEXPRESS", help="SQL Server instance (default: .\\SQLEXPRESS)")
    parser.add_argument("--database", default="RailOptDb", help="Target database (default: RailOptDb)")
    args = parser.parse_args()

    t0 = time.perf_counter()
    csv_dir = Path(args.csv_dir)
    if not csv_dir.exists():
        raise FileNotFoundError(f"CSV directory not found: {csv_dir.resolve()}")

    clear_database(args.server, args.database)
    ensure_synthetic_customers(args.server, args.database, 100)

    print("[3/4] Bulk inserting CSV files in relational order...")
    single_tables = [
        ("Stations", "stations.csv"),
        ("Routes", "routes.csv"),
        ("RouteStations", "route_stations.csv"),
    ]
    for table, filename in single_tables:
        f = csv_dir / filename
        if f.exists():
            t_step = time.perf_counter()
            bulk_insert_files(args.server, args.database, table, [f], has_header=True)
            print(f"  Loaded {table} ({time.perf_counter() - t_step:.2f}s)")

    part_tables = [
        ("Trains", "trains_p*.csv"),
        ("TrainCarriages", "train_carriages_p*.csv"),
        ("Seats", "seats_p*.csv"),
        ("TrainTrips", "train_trips_p*.csv"),
        ("TripSchedules", "trip_schedules_p*.csv"),
        ("Bookings", "bookings_p*.csv"),
        ("SeatReservations", "seat_reservations_p*.csv"),
        ("Tickets", "tickets_p*.csv"),
    ]
    for table, pattern in part_tables:
        files = sorted(csv_dir.glob(pattern))
        if files:
            t_step = time.perf_counter()
            bulk_insert_files(args.server, args.database, table, files, has_header=False)
            print(f"  Loaded {table} from {len(files)} part(s) ({time.perf_counter() - t_step:.2f}s)")

    print("[4/4] Verifying row counts...")
    verify_sql = """
    SELECT 'Stations' AS [Table], COUNT(*) AS [Rows] FROM dbo.Stations
    UNION ALL SELECT 'Routes', COUNT(*) FROM dbo.Routes
    UNION ALL SELECT 'RouteStations', COUNT(*) FROM dbo.RouteStations
    UNION ALL SELECT 'Trains', COUNT(*) FROM dbo.Trains
    UNION ALL SELECT 'TrainCarriages', COUNT(*) FROM dbo.TrainCarriages
    UNION ALL SELECT 'Seats', COUNT(*) FROM dbo.Seats
    UNION ALL SELECT 'TrainTrips', COUNT(*) FROM dbo.TrainTrips
    UNION ALL SELECT 'TripSchedules', COUNT(*) FROM dbo.TripSchedules
    UNION ALL SELECT 'Bookings', COUNT(*) FROM dbo.Bookings
    UNION ALL SELECT 'SeatReservations', COUNT(*) FROM dbo.SeatReservations
    UNION ALL SELECT 'Tickets', COUNT(*) FROM dbo.Tickets;
    """
    proc = subprocess.run(
        ["sqlcmd", "-S", args.server, "-d", args.database, "-E", "-C", "-Q", verify_sql],
        capture_output=True,
        text=True,
    )
    print(proc.stdout)
    print(f"=== Completed in {time.perf_counter() - t0:.2f}s ===")


if __name__ == "__main__":
    main()
