namespace RailOpt.Application.Interfaces;

public record PassengerRecordDto(
    string Id,
    string FullName,
    string Email,
    string PhoneNumber,
    DateTime CreatedAt);

public interface IUserDirectory
{
    Task<List<PassengerRecordDto>> GetAllUsersAsync(CancellationToken ct = default);
    Task<int> GetTotalUserCountAsync(CancellationToken ct = default);
}
