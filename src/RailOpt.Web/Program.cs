using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using RailOpt.Application.Interfaces;
using RailOpt.Application.Options;
using RailOpt.Infrastructure.Data;
using RailOpt.Infrastructure.Identity;
using RailOpt.Infrastructure.Seeders;

var builder = WebApplication.CreateBuilder(args);

var connectionString = builder.Configuration.GetConnectionString("DefaultConnection")
    ?? throw new InvalidOperationException("Connection string 'DefaultConnection' not found.");

builder.Services.Configure<RailOptSettings>(builder.Configuration.GetSection(RailOptSettings.SectionName));

builder.Services.AddDbContext<RailOptDbContext>(options =>
    options.UseSqlServer(connectionString));

builder.Services.AddScoped<IRailOptDbContext>(sp => sp.GetRequiredService<RailOptDbContext>());
builder.Services.AddScoped<IUserDirectory, UserDirectory>();
builder.Services.AddScoped<RailOpt.Application.Services.RailwayAdminService>();
builder.Services.AddScoped<RailOpt.Application.Services.TripSearchService>();
builder.Services.AddScoped<RailOpt.Application.Services.BookingService>();
builder.Services.AddScoped<RailOpt.Application.Services.SortingReportService>();
builder.Services.AddScoped<RailOpt.Application.Services.AnalyticsService>();
builder.Services.AddScoped<RailOpt.Analysis.Benchmarking.SortingBenchmarkService>();
builder.Services.AddScoped<RailOpt.Analysis.Selection.QuickSelectAlgorithm>();
builder.Services.AddScoped<RailOpt.Analysis.Optimization.KnapsackSolver>();
builder.Services.AddScoped<RailOpt.Visualization.Services.RailwayVisualizationService>();

builder.Services.AddIdentity<ApplicationUser, IdentityRole>(options =>
{
    options.User.RequireUniqueEmail = true;
    options.Password.RequireDigit = true;
    options.Password.RequiredLength = 8;
    options.Password.RequireUppercase = true;
    options.Password.RequireLowercase = true;
    options.Password.RequireNonAlphanumeric = true;
    options.Lockout.MaxFailedAccessAttempts = 5;
})
.AddEntityFrameworkStores<RailOptDbContext>()
.AddDefaultTokenProviders();

builder.Services.ConfigureApplicationCookie(options =>
{
    options.LoginPath = "/Account/Login";
    options.AccessDeniedPath = "/Account/AccessDenied";
    options.Cookie.SameSite = SameSiteMode.Lax;
    options.Events.OnRedirectToLogin = ctx =>
    {
        if (ctx.Request.Path.StartsWithSegments("/api"))
        {
            ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
            return Task.CompletedTask;
        }
        ctx.Response.Redirect(ctx.RedirectUri);
        return Task.CompletedTask;
    };
    options.Events.OnRedirectToAccessDenied = ctx =>
    {
        if (ctx.Request.Path.StartsWithSegments("/api"))
        {
            ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
            return Task.CompletedTask;
        }
        ctx.Response.Redirect(ctx.RedirectUri);
        return Task.CompletedTask;
    };
});

builder.Services.AddCors(options =>
{
    options.AddPolicy("ReactClient", policy =>
    {
        policy.WithOrigins("http://localhost:5173", "http://127.0.0.1:5173", "https://localhost:5173")
              .AllowAnyHeader()
              .AllowAnyMethod()
              .AllowCredentials();
    });
});

builder.Services.AddControllersWithViews()
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter());
    });

var app = builder.Build();

if (!app.Environment.IsDevelopment())
{
    app.UseExceptionHandler("/Home/Error");
    app.UseHsts();
}

app.UseHttpsRedirection();
app.UseRouting();

app.UseCors("ReactClient");

app.UseAuthentication();
app.UseAuthorization();

app.MapStaticAssets();

app.MapControllers();

app.MapControllerRoute(
    name: "areas",
    pattern: "{area:exists}/{controller=Dashboard}/{action=Index}/{id?}");

app.MapControllerRoute(
    name: "default",
    pattern: "{controller=Home}/{action=Index}/{id?}")
    .WithStaticAssets();

if (app.Environment.IsDevelopment())
{
    await DbSeeder.SeedAsync(app.Services, app.Environment.IsDevelopment());
}

app.Run();
