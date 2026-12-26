"""Compare runtime XML, English mirrors and Vietnamese structural contracts."""
from pathlib import Path
import json
import re
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parents[2]
LIB = ROOT / "AgentHarnessLocal-fe/AgentHarnessLocal-library"
EN = ROOT / "system-prompts-en"
VI = ROOT / "system-prompts-vie"
RUNTIME = LIB / "system-prompts"
SKILLS = {
    RUNTIME: LIB / "skills/web-research",
    EN: ROOT / "skills/web-research/en",
    VI: ROOT / "skills/web-research/vie",
}


def xml(path):
    text = path.read_text()
    for target in re.findall(r"\]\(([^)]+\.md)\)", text):
        assert (path.parent / target).resolve().is_file(), (path, target)
    body = text.split('```xml', 1)[-1].split('```', 1)[0].strip()
    return ET.fromstring(body)


def structure(doc):
    return [(element.tag, element.attrib) for element in doc.iter()]


def check_skill(relative, layer):
    runtime = xml(SKILLS[RUNTIME] / relative)
    assert runtime.get("layer") == str(layer)
    assert ET.tostring(runtime) == ET.tostring(xml(SKILLS[EN] / relative)), relative
    assert structure(runtime) == structure(xml(SKILLS[VI] / relative)), relative
    return runtime


def check_routes(root):
    query = root / "query-analysis.md"
    analysis = xml(query)
    route = analysis.find('./routing/catalog[@branch="web"]')
    index = root / route.get("file")
    assert index == root / "tools/web-tool-index.md"
    contract = analysis.find("./routing/contract")
    assert (query.parent / contract.get("file")).resolve() == root / "routing-contract.md"
    assert (root / contract.get("file")).is_file()
    assert [item.tag for item in analysis.find("./breakdown")] == [
        "request", "subject", "scope", "expected_output", "evidence",
    ]
    for field, terms in {
        "subject": {"disambiguation"},
        "expected_output": {"lead_section"},
        "evidence": {"verifiability", "reliable_sources"},
    }.items():
        refs = analysis.findall(f"./breakdown/{field}/reference")
        assert {ref.get("term") for ref in refs} == terms
        assert all(ref.get("url", "").startswith("https://en.wikipedia.org/wiki/Wikipedia:") for ref in refs)
    doc = xml(index)
    links = doc.find("./guide")
    assert links.get("response") == "researchGuide"
    guide_path = (index.parent / links.get("file")).resolve()
    assert guide_path == root / "tools/web-research.md"
    guide = xml(guide_path)
    assert guide.tag == "web_research" and guide.get("name") == "web-research"
    assert guide.find("./working_memory").get("tool") == "update_memory"
    assert guide.findall("./workflow/step")
    assert doc.find("./skill") is None and doc.find("./workflow") is None
    assert "read_skill" not in query.read_text() and "read_skill" not in index.read_text()
    tools = doc.findall(".//tool")
    assert {t.get("name") for t in tools} == {
        "web_search", "web_fetch", "web_browser", "web_inspect", "web_api"
    }
    for tool in tools:
        path = (index.parent / tool.get("file")).resolve()
        assert path.parent == root / "tools/web"
        assert xml(path).get("name") == tool.get("name"), path


def check_layout(root):
    """Each guide has a single physical location, shared by editor and runtime."""
    for old in ("web", "code", "skills"):
        assert not (root / old).exists() and not (root / old).is_symlink(), root / old
    folder = SKILLS[root]
    assert not list(root.rglob("skills"))
    assert folder.is_dir() and not folder.is_symlink()
    assert not (folder / "SKILL.md").exists()
    assert all(not path.is_symlink() for path in folder.rglob("*"))
    query = xml(root / "query-analysis.md")
    contract = xml(root / "routing-contract.md")
    for branch in ("code", "web"):
        folder = root / "tools" / branch
        for p in [folder, *folder.rglob("*")]:
            assert not p.is_symlink(), p
        path = f"tools/{branch}-tool-index.md"
        assert query.find(f'.//catalog[@branch="{branch}"]').get("file") == path
        assert contract.find(f'.//route[@branch="{branch}"]').get("file") == path
        tools = xml(root / path).findall(".//tool")
        assert tools and {(folder.parent / t.get("file")).resolve() for t in tools} == set(folder.glob("*.md"))
        for tool in tools:
            guide = xml(folder.parent / tool.get("file"))
            assert guide.get("name") == tool.get("name") and guide.get("branch") == branch


def main():
    for root in SKILLS:
        check_layout(root)
    catalog = check_skill("web-skills.md", 1)
    assert not list((LIB / "skills").glob("layer-*/web"))
    sections = [section.get("name") for section in catalog.findall('./skill[@name="web-research"]/section')]
    assert sections == ["workflow", "domains", "examples"]
    for root in SKILLS:
        check_routes(root)
    registry = (ROOT / "AgentHarnessLocal-fe/src-tauri/src/services/tool_catalog/skill.rs").read_text()
    documents = re.findall(r'document!\("([^"]+)", "([^"]+)", "([^"]+)"\)', registry)
    catalog_documents = [
        (skill.get("name"), section.get("name"), section.get("file"))
        for skill in catalog.findall("skill")
        for section in skill.findall("section")
    ]
    assert catalog_documents == documents
    declared = [(name, section) for name, section, _ in catalog_documents]
    assert len(set(declared)) == len(declared)
    assert all(skill.findtext("scope").strip() and skill.findall("section")
               for skill in catalog.findall("skill"))
    paths = {path for _, _, path in documents}
    for root in SKILLS:
        folder = SKILLS[root]
        assert {p.relative_to(folder).as_posix() for p in folder.rglob("*.md")} == paths | {"web-skills.md"}
    for name, section, relative in documents:
        layer = 4 if relative == "examples.md" else 3
        doc = check_skill(relative, layer)
        assert doc.get("section") == section and doc.get("name") == name
        if relative == "domains.md":
            domains = doc.findall("domain")
            assert len(domains) == 11
            assert len({item.get("name") for item in domains}) == len(domains)
            assert all(item.text.strip() for item in domains)
    for root in SKILLS:
        for section, endpoints in {
            "digital-library": {"open-library": "https://openlibrary.org/search.json?"},
            "scholarly-indexes": {
                "openalex": "https://api.openalex.org/works?",
                "crossref": "https://api.crossref.org/works/",
            },
        }.items():
            path = SKILLS[root] / f"sources/{section}.md"
            calls = {e.get("stage"): e for e in xml(path).findall("./api_calls/call")}
            for source, endpoint in endpoints.items():
                command = json.loads(calls[source].text)
                url = command["arguments"]["url"]
                assert command["name"] == "web_api" and url.startswith(endpoint), (path, source)
                assert url in path.read_text(), (path, source)
    assert paths == {f"{s}.md" for s in sections} | {
        f"sources/{s}.md" for s in ("wikipedia", "digital-library", "textbooks", "scholarly-indexes",
                                   "scholarly-research", "official-data", "technical-docs", "news")
    }
    for path in ["routing-contract.md", "tools/web-tool-index.md", "tools/web-research.md", "query-analysis.md", "tools/web/web-fetch.md"]:
        runtime = xml(RUNTIME / path)
        en = xml(EN / path)
        vi = xml(VI / path)
        assert ET.tostring(runtime) == ET.tostring(en), path
        assert structure(runtime) == structure(vi), path
        if path == "routing-contract.md":
            for contract in [runtime, vi]:
                write = contract.find('./operation[@name="update_memory"]')
                assert {e.get("name") for e in write.findall("./parameters/parameter")} == {
                    "summary", "next_action", "refs", "plan", "expected_output", "missing"}
                operation = contract.find('./operation[@name="read_skill"]')
                choices = operation.find('./parameters/parameter[@name="section"]')
                assert choices.get("required") == "true"
                assert choices.get("values").split() == list(dict.fromkeys(section for _, section in declared))
                kinds = operation.find('./parameters/parameter[@name="skill"]')
                assert kinds.get("values").split() == list(dict.fromkeys(name for name, _ in declared))
    print("Web Skill XML and links OK")


if __name__ == "__main__":
    main()
