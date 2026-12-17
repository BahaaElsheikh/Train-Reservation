using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace RailOpt.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddTripScheduleSearchIndex : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_TripSchedules_StationId",
                table: "TripSchedules");

            migrationBuilder.CreateIndex(
                name: "IX_TripSchedules_StationId_DepartureDateTime",
                table: "TripSchedules",
                columns: new[] { "StationId", "DepartureDateTime" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_TripSchedules_StationId_DepartureDateTime",
                table: "TripSchedules");

            migrationBuilder.CreateIndex(
                name: "IX_TripSchedules_StationId",
                table: "TripSchedules",
                column: "StationId");
        }
    }
}
