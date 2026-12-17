namespace RailOpt.Analysis.DatasetGeneration;

public record SyntheticProductRecord(
    string ProductCode,
    string Name,
    string Category,
    decimal Price,
    int Weight,
    decimal Profit);

public static class SyntheticProductDatasetGenerator
{
    private static readonly string[] Categories = ["Electronics", "Accessories", "Travel Gear", "Rail Passes", "Hardware"];

    public static List<SyntheticProductRecord> GenerateProducts(int size, int seed = 101)
    {
        var rng = new Random(seed);
        var list = new List<SyntheticProductRecord>(size);
        for (var i = 1; i <= size; i++)
        {
            var price = Math.Round(25m + (decimal)rng.NextDouble() * 975m, 2);
            var weight = rng.Next(1, 12);
            var profit = Math.Round(price * (0.15m + (decimal)rng.NextDouble() * 0.45m), 2);
            list.Add(new SyntheticProductRecord(
                $"PRD-{i:D5}",
                $"Product #{i}",
                Categories[i % Categories.Length],
                price,
                weight,
                profit));
        }
        return list;
    }
}
