namespace RailOpt.Infrastructure.Seeders;

/// <summary>
/// Verified WGS84 geographic coordinates (Latitude, Longitude) for Egyptian railway stations.
/// Source: OpenStreetMap / GeoNames main city railway station locations (approximate precision ~0.005 deg).
/// </summary>
public static class EgyptStationCoordinates
{
    public static readonly IReadOnlyDictionary<string, (double Lat, double Lng)> ByCode =
        new Dictionary<string, (double Lat, double Lng)>(StringComparer.OrdinalIgnoreCase)
        {
            ["MTW"] = (31.3543, 27.2373), // Marsa Matruh
            ["ALM"] = (30.8300, 28.9550), // El Alamein
            ["BRG"] = (30.9167, 29.5467), // Borg El Arab
            ["ALX"] = (31.1930, 29.9060), // Alexandria Misr
            ["SGB"] = (31.2194, 29.9417), // Sidi Gaber
            ["RSD"] = (31.4044, 30.4164), // Rosetta (Rashid)
            ["KFD"] = (31.1338, 30.1297), // Kafr El-Dawwar
            ["DMH"] = (31.0341, 30.4682), // Damanhur
            ["DMT"] = (31.4175, 31.8144), // Damietta
            ["PSD"] = (31.2565, 32.2841), // Port Said
            ["KFS"] = (31.1107, 30.9388), // Kafr El-Sheikh
            ["MHL"] = (30.9706, 31.1669), // El-Mahalla El-Kubra
            ["MNS"] = (31.0409, 31.3785), // Mansoura
            ["TNT"] = (30.7865, 31.0004), // Tanta
            ["ZGZ"] = (30.5877, 31.5020), // Zagazig
            ["ISM"] = (30.5965, 32.2715), // Ismailia
            ["SUZ"] = (29.9668, 32.5498), // Suez
            ["SHB"] = (30.5503, 31.0106), // Shibin El-Kom
            ["BNH"] = (30.4660, 31.1848), // Banha
            ["QLY"] = (30.1792, 31.2056), // Qalyub
            ["SHK"] = (30.1286, 31.2422), // Shubra El-Kheima
            ["CAI"] = (30.0636, 31.2470), // Cairo Ramses
            ["GIZ"] = (30.0131, 31.2089), // Giza
            ["BDR"] = (29.8495, 31.2721), // Badrashin
            ["WST"] = (29.3378, 31.2056), // El-Wasta
            ["FYM"] = (29.3084, 30.8428), // Fayoum
            ["BSF"] = (29.0661, 31.0994), // Beni Suef
            ["BBA"] = (28.9208, 30.9853), // Biba
            ["MGH"] = (28.6483, 30.8422), // Maghagha
            ["BMZ"] = (28.4961, 30.8028), // Beni Mazar
            ["SML"] = (28.3121, 30.7101), // Samalut
            ["MNY"] = (28.1099, 30.7503), // Minya
            ["ABQ"] = (27.9312, 30.8384), // Abu Qurqas
            ["MLW"] = (27.7314, 30.8416), // Mallawi
            ["DRT"] = (27.5560, 30.8076), // Dayrut
            ["MNF"] = (27.3104, 30.9700), // Manfalut
            ["ASY"] = (27.1809, 31.1837), // Asyut
            ["ABT"] = (27.0441, 31.3190), // Abu Tig
            ["TMA"] = (26.9125, 31.4342), // Tima
            ["THT"] = (26.7693, 31.5021), // Tahta
            ["SHG"] = (26.5569, 31.6948), // Sohag
            ["GRG"] = (26.3383, 31.8916), // Girga
            ["BLY"] = (26.2357, 32.0035), // El-Balyana
            ["NGH"] = (26.0495, 32.2414), // Nag Hammadi
            ["QNA"] = (26.1551, 32.7160), // Qena
            ["QUS"] = (25.9141, 32.7636), // Qus
            ["LXR"] = (25.6969, 32.6421), // Luxor
            ["ESN"] = (25.2934, 32.5540), // Esna
            ["EDF"] = (24.9779, 32.8734), // Edfu
            ["KMB"] = (24.4760, 32.9463), // Kom Ombo
            ["ASW"] = (24.0942, 32.8998), // Aswan
            ["HSD"] = (23.9707, 32.8777), // High Dam (El-Sadd El-Aali)
        };
}
