from scripts.product_update_parsers import parse_higgs_changelog


def test_reference_mode_is_a_capability_upgrade_not_a_second_integration():
    page = """<h1>What's new</h1><time>December 17, 2026</time>
    <h2>Kling 4.5 Preview now generates from reference images</h2>
    <p>Feature</p><p>Models</p><p>A Reference mode was added to Kling 4.5 Preview.</p>
    <time>December 14, 2026</time><h2>Kling 4.5 Preview</h2>
    <p>Feature</p><p>Models</p><p>An early version is now on Higgsfield.</p>"""
    rows = list(parse_higgs_changelog(page, {}).values())
    assert [r["updateType"] for r in rows] == ["product-improvement", "model-integration"]
