"""Compare runtime XML, English mirrors and Vietnamese structural contracts."""
from pathlib import Path
import json
import re
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parents[2]
LIB = ROOT / "AgentHarnessLocal-fe/AgentHarnessLocal-library"
EN = ROOT / "system-prompts-en"
VI = ROOT / "system-prompts-vie"


def xml(path):
    text = path.read_text()
    for target in re.findall(r"\]\(([^)]+\.md)\)", text):
        assert (path.parent / target).resolve().is_file(), (path, target)
    body = text.split('```xml', 1)[-1].split('```', 1)[0].strip()
    return ET.fromstring(body)


def structure(doc):
    return [(element.tag, element.attrib) for element in doc.iter()]


def check_skill(relative, layer):
    runtime = xml(LIB / "system-prompts/web/skills" / relative)
    assert runtime.get("layer") == str(layer)
    assert ET.tostring(runtime) == ET.tostring(xml(EN / "web/skills" / relative)), relative
    assert structure(runtime) == structure(xml(VI / "web/skills" / relative)), relative
    return runtime


def check_routes(root, sections):
    query = root / "query-analysis.md"
    route = xml(query).find('.//catalog[@branch="web"]')
    index = root / route.get("file")
    assert index == root / "web/web-tool-index.md"
    assert f"]({route.get('file')})" in query.read_text()
    doc = xml(index)
    card = doc.find("./working_memory")
    assert card is not None and card.get("tool") == "update_memory"
    assert set(json.loads(card.findtext("example"))) == {"summary", "next_action", "refs"}
    skill = doc.find('./skill[@name="web-research"]')
    assert skill.get("layer") == "2" and skill.findtext("scope").strip()
    assert skill.find("references").get("sections").split() == sections
    assert [e.get("section") for e in doc.findall("./workflow/*[@section]")] == sections
    args = doc.findall('./skill_request/call_format/command[@name="read_skill"]/argument')
    assert {arg.get("name"): arg.get("required") for arg in args} == {
        "skill": "true", "section": "true"
    }
    command = json.loads(doc.findtext("./skill_request/example"))
    assert command == {"name": "read_skill", "arguments": {
        "skill": "web-research", "section": "verification"
    }}
    tools = doc.findall(".//tool")
    assert {t.get("name") for t in tools} == {
        "web_search", "web_fetch", "web_browser", "web_inspect", "web_api"
    }
    targets = {(index.parent / name).resolve()
               for name in re.findall(r"\]\(([^)]+\.md)\)", index.read_text())}
    for tool in tools:
        path = (index.parent / tool.get("file")).resolve()
        assert path in targets and xml(path).get("name") == tool.get("name"), path
    assert {path.stem for path in targets} >= {"web-skills", *sections}
    for path in targets:
        if path.stem in sections:
            assert xml(path).get("section") == path.stem, path


def check_layout(root):
    """Each guide has a single physical location, shared by editor and runtime."""
    for old in ("tools", "skills"):
        assert not (root / old).exists() and not (root / old).is_symlink(), root / old
    assert [p for p in root.rglob("skills") if p.is_dir()] == [root / "web/skills"]
    assert not (root / "web/skills/SKILL.md").exists()
    query = xml(root / "query-analysis.md")
    contract = xml(root / "routing-contract.md")
    for branch in ("code", "web"):
        folder = root / branch
        for p in [folder, *folder.rglob("*")]:
            assert not p.is_symlink(), p
        path = f"{branch}/{branch}-tool-index.md"
        assert query.find(f'.//catalog[@branch="{branch}"]').get("file") == path
        assert contract.find(f'.//route[@branch="{branch}"]').get("file") == path
        tools = xml(root / path).findall(".//tool")
        assert tools and {folder / t.get("file") for t in tools} == set((folder / "tools").glob("*.md"))
        for tool in tools:
            guide = xml(folder / tool.get("file"))
            assert guide.get("name") == tool.get("name") and guide.get("branch") == branch


def main():
    for root in [LIB / "system-prompts", EN, VI]:
        check_layout(root)
    check_skill("web-skills.md", 1)
    assert not list((LIB / "skills").glob("layer-*/web"))
    index = xml(LIB / "system-prompts/web/web-tool-index.md")
    skill = index.find('./skill[@name="web-research"]')
    sections = skill.find("references").get("sections").split()
    assert sections == [
        "search-strategy", "source-selection", "content-extraction",
        "verification", "citation", "error-recovery", "news",
    ]
    for root in [LIB / "system-prompts", EN, VI]:
        check_routes(root, sections)
    for section in sections:
        example = section == "news"
        prefix = "examples/" if example else ""
        doc = check_skill(prefix + section + ".md", 4 if example else 3)
        assert doc.get("section") == section and doc.get("name") == skill.get("name")
    for path in ["routing-contract.md", "web/web-tool-index.md", "query-analysis.md", "web/tools/web-fetch.md"]:
        runtime = xml(LIB / "system-prompts" / path)
        assert ET.tostring(runtime) == ET.tostring(xml(EN / path)), path
        vi = xml(VI / path)
        assert structure(runtime) == structure(vi), path
        if path == "routing-contract.md":
            for contract in [runtime, vi]:
                write = contract.find('./operation[@name="update_memory"]')
                assert {e.get("name") for e in write.findall("./parameters/parameter")} == {
                    "summary", "next_action", "refs"}
                operation = contract.find('./operation[@name="read_skill"]')
                choices = operation.find('./parameters/parameter[@name="section"]')
                assert choices.get("required") == "true"
                assert choices.get("values").split() == sections
    print("Web Skill XML and links OK")


if __name__ == "__main__":
    main()
