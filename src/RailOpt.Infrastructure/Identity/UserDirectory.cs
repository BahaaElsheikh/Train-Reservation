using Microsoft.EntityFrameworkCore;
using RailOpt.Application.Interfaces;
using RailOpt.Infrastructure.Data;

namespace RailOpt.Infrastructure.Identity;

public class UserDirectory : IUserDirectory
{
    private readonly RailOptDbContext _db;

    public UserDirectory(RailOptDbContext db) => _db = db;

    public Task<List<PassengerRecordDto>> GetAllUsersAsync(CancellationToken ct = default) =>
        _db.Users
            .AsNoTracking()
            .Select(u => new PassengerRecordDto(
                u.Id,
                u.FullName,
                u.Email ?? string.Empty,
                u.PhoneNumber ?? string.Empty,
                u.CreatedAt))
            .ToListAsync(ct);

    public Task<int> GetTotalUserCountAsync(CancellationToken ct = default) =>
        _db.Users.AsNoTracking().CountAsync(ct);
}
