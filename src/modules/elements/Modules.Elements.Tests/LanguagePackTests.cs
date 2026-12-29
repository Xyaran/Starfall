using AwesomeAssertions;
using Starlights.Modules.Elements.Integration;

namespace Starlights.Modules.Elements.Tests;

[TestClass]
public class LanguagePackTests
{
    [TestMethod]
    public void A_pack_names_elements_by_their_Aurora_id()
    {
        var pack = LanguagePacks.Parse("""
            {
              "language": "fr",
              "attribution": "Noms : vocabulaire d'aidedd.org",
              "elements": {
                "ID_WOTC_PHB_CLASS_WIZARD": { "name": " Magicien ", "description": "Un érudit." },
                "ID_WOTC_PHB_CLASS_ROGUE": { "name": "Roublard" },
                "ID_WOTC_PHB_CLASS_SORCERER": { "name": "Ensorceleur", "choices": { "Skill Proficiency (Sorcerer)": " Compétences (Ensorceleur) ", "Tool Proficiency (Sorcerer)": "" } },
                "ID_WOTC_PHB_CLASS_MONK": { "name": "  ", "description": "sans nom : ignoré" },
              }
            }
            """);

        pack.Attribution.Should().Be("Noms : vocabulaire d'aidedd.org");
        pack.Elements.Should().HaveCount(3);
        pack.Elements!["ID_WOTC_PHB_CLASS_WIZARD"].Should().Be(new LanguagePackText("Magicien", "Un érudit."));
        pack.Elements["ID_WOTC_PHB_CLASS_ROGUE"].Description.Should().BeNull();
        pack.Elements["ID_WOTC_PHB_CLASS_ROGUE"].Choices.Should().BeNull();
        // a choice without a name says nothing
        pack.Elements["ID_WOTC_PHB_CLASS_SORCERER"].Choices.Should().BeEquivalentTo(new Dictionary<string, string> { ["Skill Proficiency (Sorcerer)"] = "Compétences (Ensorceleur)" });
    }

    [TestMethod]
    public void Full_descriptions_are_read_by_the_id_characters_store()
    {
        var texts = LanguagePacks.ParseTexts("""{ "elements": { "ID_WOTC_PHB_CLASS_DRUID": " Un druide. ", "ID_WOTC_PHB_CLASS_MONK": "  " } }""");

        texts.Should().ContainSingle();
        texts[Guid.Parse("52f0bc43-7d61-595f-a0bc-94ba334d9f85")].Should().Be("Un druide.");
    }

    [TestMethod]
    public void A_pack_points_at_the_ids_characters_store()
    {
        // the id a character keeps for the Druid class (seen in a real character)
        AuroraIds.ToGuid("ID_WOTC_PHB_CLASS_DRUID").Should().Be(Guid.Parse("52f0bc43-7d61-595f-a0bc-94ba334d9f85"));
    }

    [TestMethod]
    [DataRow("fr", "fr")]
    [DataRow(" FR ", "fr")]
    [DataRow("deu", "deu")]
    [DataRow("../secrets", null)]
    [DataRow("fr.json", null)]
    [DataRow("", null)]
    public void Only_a_plain_language_code_names_a_pack_file(string given, string? expected)
    {
        LanguagePacks.Normalize(given).Should().Be(expected);
    }
}
