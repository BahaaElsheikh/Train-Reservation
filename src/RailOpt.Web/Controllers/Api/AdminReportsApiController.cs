using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using RailOpt.Application.DTOs;
using RailOpt.Application.Services;
using RailOpt.Domain.Rules;
using RailOpt.Infrastructure.Seeders;

namespace RailOpt.Web.Controllers.Api;

[ApiController]
[Authorize(Roles = DbSeeder.AdminRole)]
[Route("api/admin/reports/sorting")]
public class AdminReportsApiController : ControllerBase
{
    private readonly SortingReportService _reportService;

    public AdminReportsApiController(SortingReportService reportService) => _reportService = reportService;

    [HttpGet("metadata")]
    public IActionResult Metadata() => Ok(SortingReportService.GetMetadata());

    [HttpPost("execute")]
    public async Task<IActionResult> Execute([FromBody] SortingReportRequestDto request, CancellationToken ct)
    {
        try
        {
            var result = await _reportService.ExecuteReportAsync(request, ct);
            return Ok(result);
        }
        catch (DomainException ex)
        {
            return BadRequest(new { error = ex.Message });
        }
    }

    public record CompareSortingRequest(
        SortingEntityCategory Category,
        string CriterionKey,
        SortDirection Direction = SortDirection.Ascending,
        int MaxRecords = 500,
        int PreviewLimit = 50);

    [HttpPost("compare")]
    public async Task<IActionResult> Compare([FromBody] CompareSortingRequest request, CancellationToken ct)
    {
        try
        {
            var result = await _reportService.CompareAlgorithmsAsync(
                request.Category,
                request.CriterionKey,
                request.Direction,
                request.MaxRecords,
                request.PreviewLimit,
                ct);
            return Ok(result);
        }
        catch (DomainException ex)
        {
            return BadRequest(new { error = ex.Message });
        }
    }
}
