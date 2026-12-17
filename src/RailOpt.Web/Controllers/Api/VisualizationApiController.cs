using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using RailOpt.Domain.Rules;
using RailOpt.Infrastructure.Seeders;
using RailOpt.Visualization.DTOs;
using RailOpt.Visualization.Services;

namespace RailOpt.Web.Controllers.Api;

[ApiController]
[Authorize(Roles = DbSeeder.AdminRole)]
[Route("api/visualization")]
public class VisualizationApiController : ControllerBase
{
    private readonly RailwayVisualizationService _vizService;

    public VisualizationApiController(RailwayVisualizationService vizService) => _vizService = vizService;

    [HttpGet("stations")]
    public async Task<IActionResult> Stations(CancellationToken ct) =>
        Ok(await _vizService.GetMapStationsAsync(ct));

    [HttpGet("routes")]
    public async Task<IActionResult> Routes([FromQuery] int maxRoutes = 100, CancellationToken ct = default) =>
        Ok(await _vizService.GetMapRoutesAsync(maxRoutes, ct));

    [HttpPost("simulation/initialize")]
    public async Task<IActionResult> InitializeSimulation([FromBody] SimulationInitRequestDto request, CancellationToken ct)
    {
        try
        {
            var result = await _vizService.InitializeSimulationAsync(request, ct);
            return Ok(result);
        }
        catch (DomainException ex)
        {
            return BadRequest(new { error = ex.Message });
        }
    }

    [HttpGet("simulation/trip/{tripId:int}")]
    public async Task<IActionResult> TripSimulation(int tripId, CancellationToken ct)
    {
        var sim = await _vizService.GetTripSimulationAsync(tripId, ct);
        return sim is null ? NotFound(new { error = "Trip not found." }) : Ok(sim);
    }

    [HttpGet("simulation/seat-occupancy")]
    public async Task<IActionResult> SeatOccupancy([FromQuery] int tripId, [FromQuery] int startSeq = 1, [FromQuery] int endSeq = 2, CancellationToken ct = default) =>
        Ok(await _vizService.GetSeatOccupancyAsync(tripId, startSeq, endSeq, ct));
}
