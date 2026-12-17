using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using RailOpt.Infrastructure.Identity;
using RailOpt.Infrastructure.Seeders;

namespace RailOpt.Web.Controllers.Api;

[ApiController]
[Route("api/auth")]
public class AuthApiController : ControllerBase
{
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly SignInManager<ApplicationUser> _signInManager;

    public AuthApiController(UserManager<ApplicationUser> userManager, SignInManager<ApplicationUser> signInManager)
    {
        _userManager = userManager;
        _signInManager = signInManager;
    }

    public record UserInfoDto(string Id, string FullName, string Email, string PhoneNumber, List<string> Roles, bool IsAdmin);
    public record LoginRequest([Required, EmailAddress] string Email, [Required] string Password, bool RememberMe = false);
    public record RegisterRequest([Required, StringLength(150, MinimumLength = 2)] string FullName, [Required, EmailAddress] string Email, [Required] string PhoneNumber, [Required, MinLength(8)] string Password);
    public record ProfileUpdateRequest([Required, StringLength(150, MinimumLength = 2)] string FullName, [Required, EmailAddress] string Email, [Required] string PhoneNumber);
    public record ChangePasswordRequest([Required] string CurrentPassword, [Required, MinLength(8)] string NewPassword);
    public record ForgotPasswordRequest([Required, EmailAddress] string Email, [Required] string PhoneNumber, [Required, MinLength(8)] string NewPassword);

    [HttpGet("me")]
    public async Task<IActionResult> Me()
    {
        if (User.Identity?.IsAuthenticated != true)
            return Ok(new { authenticated = false, user = (UserInfoDto?)null });

        var user = await _userManager.GetUserAsync(User);
        if (user is null)
            return Ok(new { authenticated = false, user = (UserInfoDto?)null });

        var roles = (await _userManager.GetRolesAsync(user)).ToList();
        return Ok(new
        {
            authenticated = true,
            user = new UserInfoDto(user.Id, user.FullName, user.Email ?? string.Empty, user.PhoneNumber ?? string.Empty, roles, roles.Contains(DbSeeder.AdminRole))
        });
    }

    [HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] LoginRequest req)
    {
        var user = await _userManager.FindByEmailAsync(req.Email.Trim());
        if (user is null)
            return Unauthorized(new { error = "Invalid email or password." });

        var result = await _signInManager.PasswordSignInAsync(user, req.Password, req.RememberMe, lockoutOnFailure: true);
        if (result.IsLockedOut)
            return StatusCode(423, new { error = "Account temporarily locked due to failed login attempts." });
        if (!result.Succeeded)
            return Unauthorized(new { error = "Invalid email or password." });

        var roles = (await _userManager.GetRolesAsync(user)).ToList();
        return Ok(new UserInfoDto(user.Id, user.FullName, user.Email ?? string.Empty, user.PhoneNumber ?? string.Empty, roles, roles.Contains(DbSeeder.AdminRole)));
    }

    [HttpPost("admin-login")]
    public async Task<IActionResult> AdminLogin([FromBody] LoginRequest req)
    {
        var user = await _userManager.FindByEmailAsync(req.Email.Trim());
        if (user is null || !await _userManager.IsInRoleAsync(user, DbSeeder.AdminRole))
            return Unauthorized(new { error = "Invalid administrator credentials." });

        var result = await _signInManager.PasswordSignInAsync(user, req.Password, req.RememberMe, lockoutOnFailure: true);
        if (!result.Succeeded)
            return Unauthorized(new { error = "Invalid administrator credentials." });

        var roles = (await _userManager.GetRolesAsync(user)).ToList();
        return Ok(new UserInfoDto(user.Id, user.FullName, user.Email ?? string.Empty, user.PhoneNumber ?? string.Empty, roles, true));
    }

    [HttpPost("register")]
    public async Task<IActionResult> Register([FromBody] RegisterRequest req)
    {
        var normalizedPhone = AccountController.NormalizePhoneNumber(req.PhoneNumber);
        if (normalizedPhone is null)
            return BadRequest(new { error = "Please enter a valid phone number (7 to 15 digits, optional leading +)." });

        var trimmedEmail = req.Email.Trim();
        if (await _userManager.FindByEmailAsync(trimmedEmail) is not null)
            return Conflict(new { error = "An account with this email address already exists." });

        var user = new ApplicationUser
        {
            UserName = trimmedEmail,
            Email = trimmedEmail,
            FullName = req.FullName.Trim(),
            PhoneNumber = normalizedPhone,
            EmailConfirmed = true
        };

        var result = await _userManager.CreateAsync(user, req.Password);
        if (!result.Succeeded)
            return BadRequest(new { error = string.Join(" ", result.Errors.Select(e => e.Description)) });

        await _userManager.AddToRoleAsync(user, DbSeeder.CustomerRole);
        await _signInManager.SignInAsync(user, isPersistent: false);

        return Ok(new UserInfoDto(user.Id, user.FullName, user.Email, user.PhoneNumber, [DbSeeder.CustomerRole], false));
    }

    [HttpPost("logout")]
    public async Task<IActionResult> Logout()
    {
        await _signInManager.SignOutAsync();
        return Ok(new { success = true });
    }

    [Authorize]
    [HttpPut("profile")]
    public async Task<IActionResult> UpdateProfile([FromBody] ProfileUpdateRequest req)
    {
        var user = await _userManager.GetUserAsync(User);
        if (user is null) return Unauthorized();

        var normalizedPhone = AccountController.NormalizePhoneNumber(req.PhoneNumber);
        if (normalizedPhone is null)
            return BadRequest(new { error = "Invalid phone number format." });

        var trimmedEmail = req.Email.Trim();
        if (!string.Equals(user.Email, trimmedEmail, StringComparison.OrdinalIgnoreCase))
        {
            if (await _userManager.Users.AnyAsync(u => u.Email == trimmedEmail && u.Id != user.Id))
                return Conflict(new { error = "Email address is already in use." });
            user.Email = trimmedEmail;
            user.UserName = trimmedEmail;
        }

        user.FullName = req.FullName.Trim();
        user.PhoneNumber = normalizedPhone;
        var res = await _userManager.UpdateAsync(user);
        if (!res.Succeeded)
            return BadRequest(new { error = string.Join(" ", res.Errors.Select(e => e.Description)) });

        await _signInManager.RefreshSignInAsync(user);
        var roles = (await _userManager.GetRolesAsync(user)).ToList();
        return Ok(new UserInfoDto(user.Id, user.FullName, user.Email ?? string.Empty, user.PhoneNumber ?? string.Empty, roles, roles.Contains(DbSeeder.AdminRole)));
    }

    [Authorize]
    [HttpPost("change-password")]
    public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordRequest req)
    {
        var user = await _userManager.GetUserAsync(User);
        if (user is null) return Unauthorized();

        var res = await _userManager.ChangePasswordAsync(user, req.CurrentPassword, req.NewPassword);
        if (!res.Succeeded)
            return BadRequest(new { error = string.Join(" ", res.Errors.Select(e => e.Description)) });

        await _signInManager.RefreshSignInAsync(user);
        return Ok(new { success = true });
    }

    [HttpPost("forgot-password")]
    public async Task<IActionResult> ForgotPassword([FromBody] ForgotPasswordRequest req)
    {
        var normalizedPhone = AccountController.NormalizePhoneNumber(req.PhoneNumber);
        var user = await _userManager.FindByEmailAsync(req.Email.Trim());
        if (user is null || normalizedPhone is null || !string.Equals(user.PhoneNumber, normalizedPhone, StringComparison.Ordinal))
            return BadRequest(new { error = "Unable to verify account details." });

        var token = await _userManager.GeneratePasswordResetTokenAsync(user);
        var res = await _userManager.ResetPasswordAsync(user, token, req.NewPassword);
        if (!res.Succeeded)
            return BadRequest(new { error = string.Join(" ", res.Errors.Select(e => e.Description)) });

        return Ok(new { success = true });
    }
}
