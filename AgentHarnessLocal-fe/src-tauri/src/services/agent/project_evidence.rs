use crate::services::files::can_preview_source;
use serde::Serialize;
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet};

const DEPENDENCY_SECTIONS: &[&str] = &[
    "optionalDependencies",
    "dependencies",
    "devDependencies",
    "peerDependencies",
];
const MAX_DEPENDENCIES: usize = 24;
const MAX_SCRIPTS: usize = 12;
const MAX_ANCHOR_BYTES: usize = 300;

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ProjectAnalysis {
    project_id: String,
    dependencies: Vec<DependencyEvidence>,
    scripts: Vec<ScriptEvidence>,
    configurations: Vec<ConfigurationEvidence>,
    unverified: Vec<Unverified>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub(crate) unverified_files: Vec<String>,
    #[serde(skip_serializing_if = "Omitted::is_empty")]
    omitted: Omitted,
}

#[derive(Clone, Debug, Serialize)]
struct Source {
    path: String,
    line: usize,
    anchor: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct DependencyEvidence {
    name: String,
    declared: String,
    declared_source: Source,
    #[serde(skip_serializing_if = "Option::is_none")]
    locked: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    locked_source: Option<Source>,
}

#[derive(Clone, Debug, Serialize)]
struct ScriptEvidence {
    name: String,
    command: String,
    source: Source,
}

#[derive(Clone, Debug, Serialize)]
struct ConfigurationEvidence {
    source: Source,
    kind: ConfigurationKind,
    #[serde(skip_serializing_if = "Option::is_none")]
    detail: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
enum ConfigurationKind {
    Config,
    DevApiProxy,
    BuildOutput,
    Desktop,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
enum Unverified {
    Lockfile,
    LockfileMismatch,
    BackendRuntime,
    Deployment,
}

#[derive(Clone, Debug, Default, Serialize)]
struct Omitted {
    #[serde(skip_serializing_if = "is_zero")]
    dependencies: usize,
    #[serde(skip_serializing_if = "is_zero")]
    scripts: usize,
}

fn is_zero(value: &usize) -> bool {
    *value == 0
}

impl Omitted {
    fn is_empty(&self) -> bool {
        self.dependencies == 0 && self.scripts == 0
    }
}

struct SourceFile<'a> {
    path: &'a str,
    text: &'a str,
    line_starts: Vec<usize>,
}

impl<'a> SourceFile<'a> {
    fn new(path: &'a str, text: &'a str) -> Self {
        let line_starts = std::iter::once(0)
            .chain(text.match_indices('\n').map(|(offset, _)| offset + 1))
            .collect();
        Self {
            path,
            text,
            line_starts,
        }
    }

    fn source(&self, offset: usize) -> Option<Source> {
        let line = self.line_starts.partition_point(|start| *start <= offset);
        let start = self.line_starts[line - 1];
        let end = self
            .line_starts
            .get(line)
            .copied()
            .unwrap_or(self.text.len());
        let anchor = self.text[start..end].trim();
        if !safe_evidence(anchor) {
            return None;
        }
        Some(Source {
            path: self.path.to_owned(),
            line,
            anchor: anchor.to_owned(),
        })
    }
}

fn safe_evidence(text: &str) -> bool {
    if text.is_empty() || text.len() > MAX_ANCHOR_BYTES || text.chars().any(char::is_control) {
        return false;
    }

    let lower = text.to_ascii_lowercase();
    // Keep common accidental credentials out of evidence, including adjoining
    // properties in compact JSON and inline environment-variable assignments.
    ![
        "_token=",
        "_token\"",
        "_key=",
        "_key\"",
        "password=",
        "password\"",
        "authorization:",
        "authorization\"",
        "-----begin private key",
    ]
    .iter()
    .any(|marker| lower.contains(marker))
        && !lower.split("://").skip(1).any(|rest| {
            rest.split([' ', '\t', '\'', '"'])
                .next()
                .is_some_and(|url| {
                    url.contains(['?', '#'])
                        || url
                            .split('/')
                            .next()
                            .is_some_and(|authority| authority.contains('@'))
                })
        })
}

struct JsonFile<'a> {
    source: SourceFile<'a>,
    value: Value,
    locations: JsonLocation,
}

impl<'a> JsonFile<'a> {
    fn parse(path: &'a str, text: &'a str) -> Option<Self> {
        let value: Value = serde_json::from_str(text).ok()?;
        value.as_object()?;
        // serde validates the JSON and its nesting before the offset walk. The
        // walk follows structure and decoded keys, including escaped names.
        let locations = JsonLocations { text, offset: 0 }.value()?;
        Some(Self {
            source: SourceFile::new(path, text),
            value,
            locations,
        })
    }

    fn cite(&self, path: &[&str]) -> Option<Source> {
        let location = path
            .iter()
            .try_fold(&self.locations, |node, key| node.fields.get(*key))?;
        self.source.source(location.offset)
    }
}

struct JsonLocation {
    offset: usize,
    fields: BTreeMap<String, JsonLocation>,
}

struct JsonLocations<'a> {
    text: &'a str,
    offset: usize,
}

impl JsonLocations<'_> {
    fn peek(&self) -> Option<u8> {
        self.text.as_bytes().get(self.offset).copied()
    }

    fn space(&mut self) {
        while matches!(self.peek(), Some(b' ' | b'\r' | b'\t' | b'\n')) {
            self.offset += 1;
        }
    }

    fn string(&mut self) -> Option<&str> {
        let start = self.offset;
        self.offset += 1;
        loop {
            let byte = self.peek()?;
            self.offset += 1;
            match byte {
                b'"' => return self.text.get(start..self.offset),
                b'\\' => self.offset += 1,
                _ => {}
            }
        }
    }

    fn value(&mut self) -> Option<JsonLocation> {
        self.space();
        let offset = self.offset;
        let mut fields = BTreeMap::new();
        match self.peek()? {
            b'{' => {
                self.offset += 1;
                self.space();
                while self.peek()? != b'}' {
                    let key = serde_json::from_str::<String>(self.string()?).ok()?;
                    self.space();
                    self.offset += 1; // Colon.
                    fields.insert(key, self.value()?);
                    self.space();
                    if self.peek()? == b',' {
                        self.offset += 1;
                        self.space();
                    }
                }
                self.offset += 1;
            }
            b'[' => {
                self.offset += 1;
                self.space();
                while self.peek()? != b']' {
                    self.value()?;
                    self.space();
                    if self.peek()? == b',' {
                        self.offset += 1;
                    }
                }
                self.offset += 1;
            }
            b'"' => {
                self.string()?;
            }
            _ => {
                while self.peek().is_some_and(|byte| {
                    !matches!(byte, b',' | b']' | b'}' | b' ' | b'\r' | b'\t' | b'\n')
                }) {
                    self.offset += 1;
                }
            }
        }
        Some(JsonLocation { offset, fields })
    }
}

enum NpmLock<'a> {
    V1(JsonFile<'a>),
    Modern(JsonFile<'a>),
}

impl<'a> NpmLock<'a> {
    fn parse(path: &'a str, text: &'a str) -> Option<Self> {
        let json = JsonFile::parse(path, text)?;
        match json.value["lockfileVersion"].as_u64()? {
            1 if json.value["dependencies"].is_object() => Some(Self::V1(json)),
            2 | 3 if json.value["packages"][""].is_object() => Some(Self::Modern(json)),
            _ => None,
        }
    }

    fn matches_root(&self, manifest: &Value) -> bool {
        let Self::Modern(lock) = self else {
            return true;
        };
        let root = &lock.value["packages"][""];
        let names_match = |key| match (manifest[key].as_str(), root[key].as_str()) {
            (Some(manifest), Some(locked)) => manifest == locked,
            _ => true,
        };
        names_match("name")
            && names_match("version")
            && DEPENDENCY_SECTIONS.iter().all(|section| {
                match (manifest[section].as_object(), root[section].as_object()) {
                    (Some(manifest), Some(locked)) => manifest == locked,
                    (Some(entries), None) | (None, Some(entries)) => entries.is_empty(),
                    (None, None) => true,
                }
            })
    }

    fn version(
        &self,
        section: &str,
        name: &str,
        declared: &str,
    ) -> Result<Option<(String, Source)>, ()> {
        let module_path = format!("node_modules/{name}");
        let (lock, keys, entry) = match self {
            Self::Modern(lock) => {
                if lock.value["packages"][""][section][name].as_str() != Some(declared) {
                    return Err(());
                }
                (
                    lock,
                    &["packages", module_path.as_str(), "version"][..],
                    &lock.value["packages"][&module_path],
                )
            }
            Self::V1(lock) => (
                lock,
                &["dependencies", name, "version"][..],
                &lock.value["dependencies"][name],
            ),
        };
        let Some(version) = entry["version"].as_str() else {
            // Platform-specific optional packages may be absent, and npm
            // workspace links are recorded without a version at this path.
            return if section == "optionalDependencies"
                || section == "peerDependencies"
                || entry["link"] == true
            {
                Ok(None)
            } else {
                Err(())
            };
        };
        if is_release_version(declared) && version != declared.trim_start_matches('v') {
            return Err(());
        }
        Ok(safe_evidence(version)
            .then(|| lock.cite(keys))
            .flatten()
            .map(|source| (version.to_owned(), source)))
    }
}

fn is_release_version(version: &str) -> bool {
    let version = version.trim_start_matches('v');
    let components = version.split('.').collect::<Vec<_>>();
    components.len() == 3
        && components
            .iter()
            .all(|part| !part.is_empty() && part.bytes().all(|byte| byte.is_ascii_digit()))
}

pub(super) fn build(project_id: &str, files: &[(String, String)]) -> Option<ProjectAnalysis> {
    let find_file = |name| {
        files
            .iter()
            .find(|(path, text)| path == name && can_preview_source(text))
            .map(|(path, text)| (path.as_str(), text.as_str()))
    };
    let (path, text) = find_file("package.json")?;
    let manifest = JsonFile::parse(path, text)?;
    let lock = ["npm-shrinkwrap.json", "package-lock.json"]
        .iter()
        .find_map(|path| find_file(*path))
        .and_then(|(path, text)| NpmLock::parse(path, text));
    let mut lock_mismatch = lock
        .as_ref()
        .is_some_and(|lock| !lock.matches_root(&manifest.value));
    let mut dependencies = Vec::new();
    let mut scripts = Vec::new();
    let mut omitted = Omitted::default();
    let mut seen = BTreeSet::new();

    for section in DEPENDENCY_SECTIONS {
        let Some(entries) = manifest.value[section].as_object() else {
            continue;
        };
        for (name, value) in entries {
            let Some(declared) = value.as_str() else {
                omitted.dependencies += 1;
                continue;
            };
            if !seen.insert(name) {
                continue;
            }
            let locked =
                lock.as_ref()
                    .and_then(|lock| match lock.version(section, name, declared) {
                        Ok(locked) => locked,
                        Err(()) => {
                            lock_mismatch = true;
                            None
                        }
                    });
            let declared_source = if dependencies.len() < MAX_DEPENDENCIES
                && safe_evidence(name)
                && safe_evidence(declared)
            {
                manifest.cite(&[section, name])
            } else {
                None
            };
            let Some(declared_source) = declared_source else {
                omitted.dependencies += 1;
                continue;
            };
            let (locked, locked_source) = locked.unzip();
            dependencies.push(DependencyEvidence {
                name: name.to_owned(),
                declared: declared.to_owned(),
                declared_source,
                locked,
                locked_source,
            });
        }
    }

    if let Some(entries) = manifest.value["scripts"].as_object() {
        for (name, value) in entries {
            let script = value.as_str().filter(|command| {
                scripts.len() < MAX_SCRIPTS && safe_evidence(name) && safe_evidence(command)
            });
            match script.and_then(|command| Some((command, manifest.cite(&["scripts", name])?))) {
                Some((command, source)) => scripts.push(ScriptEvidence {
                    name: name.to_owned(),
                    command: command.to_owned(),
                    source,
                }),
                None => omitted.scripts += 1,
            }
        }
    }

    let mut unverified = Vec::new();
    if lock.is_none() {
        unverified.push(Unverified::Lockfile);
    } else if lock_mismatch {
        unverified.push(Unverified::LockfileMismatch);
    }
    unverified.extend([Unverified::BackendRuntime, Unverified::Deployment]);

    let configurations = files
        .iter()
        .filter(|(_, text)| can_preview_source(text))
        .flat_map(|(path, text)| configuration_evidence(path, text))
        .take(16)
        .collect();

    Some(ProjectAnalysis {
        project_id: project_id.to_owned(),
        dependencies,
        scripts,
        configurations,
        unverified,
        unverified_files: Vec::new(),
        omitted,
    })
}
fn configuration_evidence(path: &str, text: &str) -> Vec<ConfigurationEvidence> {
    let mut evidence = Vec::new();
    let file = SourceFile::new(path, text);
    match path {
        "vite.config.ts" | "vite.config.mts" | "vite.config.js" | "vite.config.mjs"
        | "vite.config.cts" | "vite.config.cjs" => {
            if let Some(tokens) = (JsTokens { text, offset: 0 }).group(None, 0) {
                if let Some(config) = vite_default_export(&tokens) {
                    if let Some(proxy) = config
                        .field("server")
                        .and_then(|server| server.field("proxy"))
                    {
                        if let Some((key, route)) = proxy.property("/api") {
                            let target = route
                                .literal()
                                .or_else(|| route.field("target").and_then(Token::literal));
                            if target.is_some_and(|url| {
                                url.starts_with("https://") || url.starts_with("http://")
                            }) {
                                if let Some(source) = file.source(key.offset) {
                                    evidence.push(ConfigurationEvidence {
                                        source,
                                        kind: ConfigurationKind::DevApiProxy,
                                        detail: Some("/api".to_owned()),
                                    });
                                }
                            }
                        }
                    }
                    if let Some(output) = config
                        .field("build")
                        .and_then(|build| build.field("outDir"))
                    {
                        push_build_output(&mut evidence, &file, output);
                    }
                }
            }
        }
        "src-tauri/tauri.conf.json" | "tauri.conf.json" => {
            if let Some(json) = JsonFile::parse(path, text) {
                if let Some(output) = json.value["build"]["frontendDist"]
                    .as_str()
                    .filter(|output| is_static_path(output))
                {
                    if let Some(source) = json
                        .cite(&["build", "frontendDist"])
                        .filter(|source| !source.anchor.contains("://"))
                    {
                        evidence.push(ConfigurationEvidence {
                            source,
                            kind: ConfigurationKind::Desktop,
                            detail: Some(output.to_owned()),
                        });
                    }
                }
            }
        }
        "scripts/build-mcp-glow.mjs" => {
            if let Some(tokens) = (JsTokens { text, offset: 0 }).group(None, 0) {
                let bindings = [
                    imported_binding(&tokens, "vite", "build"),
                    imported_binding(&tokens, "esbuild", "build"),
                ];
                for candidate in tokens.windows(2) {
                    if candidate[0]
                        .word()
                        .is_some_and(|name| bindings.contains(&Some(name)))
                    {
                        if let Some(options) = candidate[1].argument() {
                            let output = options
                                .field("outDir")
                                .or_else(|| options.field("outdir"))
                                .or_else(|| {
                                    options
                                        .field("build")
                                        .and_then(|build| build.field("outDir"))
                                });
                            if let Some(output) = output {
                                push_build_output(&mut evidence, &file, output);
                            }
                        }
                    }
                }
            }
        }
        "next.config.ts" | "next.config.mjs" | "next.config.js" | "nuxt.config.ts"
        | "angular.json" | "tsconfig.json" | "Cargo.toml" | "pyproject.toml" | "go.mod"
        | "pom.xml" | "build.gradle.kts" | "build.gradle" | "composer.json" | "Gemfile" => {}
        _ => return evidence,
    }

    if evidence.is_empty() {
        if let Some(source) = file.line_starts.iter().find_map(|&offset| {
            let source = config_source(&file, offset)?;
            let anchor = source.anchor.as_str();
            (anchor == "{"
                || (anchor.starts_with('[') && anchor.ends_with(']'))
                || [
                    "import ",
                    "export default ",
                    "module.exports ",
                    "module ",
                    "plugins {",
                ]
                .iter()
                .any(|prefix| anchor.starts_with(prefix)))
            .then_some(source)
        }) {
            evidence.push(ConfigurationEvidence {
                source,
                kind: ConfigurationKind::Config,
                detail: None,
            });
        }
    }
    evidence
}

fn config_source(file: &SourceFile<'_>, offset: usize) -> Option<Source> {
    file.source(offset)
        .filter(|source| !source.anchor.contains("://"))
}

fn is_static_path(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= MAX_ANCHOR_BYTES
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'_' | b'-' | b'/'))
}

fn push_build_output(
    evidence: &mut Vec<ConfigurationEvidence>,
    file: &SourceFile<'_>,
    output: &Token<'_>,
) {
    if let Some(detail) = output.literal().filter(|value| is_static_path(value)) {
        if let Some(source) = config_source(file, output.offset) {
            evidence.push(ConfigurationEvidence {
                source,
                kind: ConfigurationKind::BuildOutput,
                detail: Some(detail.to_owned()),
            });
        }
    }
}

fn imported_binding<'a>(tokens: &[Token<'a>], module: &str, name: &str) -> Option<&'a str> {
    tokens.windows(4).find_map(|statement| {
        if statement[0].word() != Some("import")
            || statement[2].word() != Some("from")
            || statement[3].literal() != Some(module)
        {
            return None;
        }
        statement[1]
            .children(b'{')?
            .split(Token::comma)
            .find_map(|binding| match binding {
                [bound] if bound.word() == Some(name) => bound.word(),
                [bound, alias_keyword, alias]
                    if bound.word() == Some(name) && alias_keyword.word() == Some("as") =>
                {
                    alias.word()
                }
                _ => None,
            })
    })
}

fn vite_default_export<'a, 'b>(tokens: &'b [Token<'a>]) -> Option<&'b Token<'a>> {
    let define_config = imported_binding(tokens, "vite", "defineConfig");
    let start = tokens
        .windows(2)
        .position(|pair| pair[0].word() == Some("export") && pair[1].word() == Some("default"))?;
    let (object, rest) = match &tokens[start + 2..] {
        [callee, args, rest @ ..] if define_config.is_some() && callee.word() == define_config => {
            (args.argument()?, rest)
        }
        [object, rest @ ..] if object.children(b'{').is_some() => (object, rest),
        _ => return None,
    };
    rest.first()
        .is_none_or(|token| token.word() == Some(";"))
        .then_some(object)
}

struct Token<'a> {
    offset: usize,
    kind: TokenKind<'a>,
}

enum TokenKind<'a> {
    Word(&'a str),
    Quoted(&'a str),
    Group(u8, Vec<Token<'a>>),
}

impl<'a> Token<'a> {
    fn word(&self) -> Option<&'a str> {
        match self.kind {
            TokenKind::Word(word) => Some(word),
            _ => None,
        }
    }

    fn literal(&self) -> Option<&'a str> {
        match self.kind {
            TokenKind::Quoted(value) if !value.contains('\\') => Some(value),
            _ => None,
        }
    }

    fn comma(&self) -> bool {
        self.word() == Some(",")
    }

    fn children(&self, delimiter: u8) -> Option<&[Token<'a>]> {
        match &self.kind {
            TokenKind::Group(open, tokens) if *open == delimiter => Some(tokens),
            _ => None,
        }
    }

    fn argument(&self) -> Option<&Token<'a>> {
        match self.children(b'(')? {
            [object] if object.children(b'{').is_some() => Some(object),
            [object, trailing] if object.children(b'{').is_some() && trailing.comma() => {
                Some(object)
            }
            _ => None,
        }
    }

    fn property(&self, name: &str) -> Option<(&Token<'a>, &Token<'a>)> {
        let mut result = None;
        for field in self.children(b'{')?.split(Token::comma) {
            let Some(key) = field.first() else { continue };
            // Spread and computed keys can overwrite a statically named option.
            if key.word() == Some(".") || key.children(b'[').is_some() {
                return None;
            }
            if key.word().or_else(|| key.literal()) != Some(name) {
                continue;
            }
            let [key, colon, value] = field else {
                return None;
            };
            if colon.word() != Some(":") || result.is_some() {
                return None;
            }
            result = Some((key, value));
        }
        result
    }

    fn field(&self, name: &str) -> Option<&Token<'a>> {
        self.property(name).map(|(_, value)| value)
    }
}

// Only static JavaScript expressions are eligible as configuration evidence.
struct JsTokens<'a> {
    text: &'a str,
    offset: usize,
}

impl<'a> JsTokens<'a> {
    fn group(&mut self, until: Option<u8>, depth: usize) -> Option<Vec<Token<'a>>> {
        if depth > 64 {
            return None;
        }
        let bytes = self.text.as_bytes();
        let mut tokens = Vec::new();
        while let Some(&byte) = bytes.get(self.offset) {
            let start = self.offset;
            self.offset += 1;
            if Some(byte) == until {
                return Some(tokens);
            }
            let kind = match byte {
                byte if byte.is_ascii_whitespace() => continue,
                b'/' if bytes.get(self.offset) == Some(&b'/') => {
                    self.offset = self.text[self.offset..]
                        .find('\n')
                        .map_or(bytes.len(), |line| self.offset + line);
                    continue;
                }
                b'/' if bytes.get(self.offset) == Some(&b'*') => {
                    self.offset += self.text[self.offset + 1..].find("*/")? + 3;
                    continue;
                }
                b'\'' | b'"' => {
                    let mut escaped = false;
                    loop {
                        let next = *bytes.get(self.offset)?;
                        self.offset += 1;
                        if !escaped && next == byte {
                            break TokenKind::Quoted(&self.text[start + 1..self.offset - 1]);
                        }
                        escaped = !escaped && next == b'\\';
                    }
                }
                b'{' | b'(' | b'[' => {
                    let closing = match byte {
                        b'{' => b'}',
                        b'(' => b')',
                        _ => b']',
                    };
                    TokenKind::Group(byte, self.group(Some(closing), depth + 1)?)
                }
                b'}' | b')' | b']' | b'`' | b'/' => return None,
                b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'_' | b'$' => {
                    while bytes.get(self.offset).is_some_and(|byte| {
                        byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'$')
                    }) {
                        self.offset += 1;
                    }
                    TokenKind::Word(&self.text[start..self.offset])
                }
                byte if byte.is_ascii() => TokenKind::Word(&self.text[start..self.offset]),
                _ => return None,
            };
            tokens.push(Token {
                offset: start,
                kind,
            });
        }
        until.is_none().then_some(tokens)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn report(files: &[(&str, &str)]) -> serde_json::Value {
        let files = files
            .iter()
            .map(|(path, content)| (path.to_string(), content.to_string()))
            .collect::<Vec<_>>();
        serde_json::to_value(build("project-1", &files).unwrap()).unwrap()
    }

    #[test]
    fn cites_root_declarations_and_lock_versions_at_the_value_lines() {
        let json = report(&[
            (
                "package.json",
                r#"{
  "scripts": {
    "dev": "vite"
  },
  "nested": {"dependencies": {"@scope/name": "wrong"}},
  "dependencies": {
    "@scope\/na\u006de":
      "^2.0.0"
  }
}"#,
            ),
            (
                "package-lock.json",
                r#"{
  "lockfileVersion": 3,
  "packages": {
    "": {"dependencies": {"@scope/name": "^2.0.0"}},
    "node_modules/other/node_modules/@scope/name": {"version": "8.0.0"},
    "node_modules/@scope/name": {
      "version": "2.1.0"
    }
  }
}"#,
            ),
        ]);

        assert_eq!(json["projectId"], "project-1");
        assert_eq!(
            json["dependencies"],
            serde_json::json!([{
                "name": "@scope/name",
                "declared": "^2.0.0",
                "declaredSource": {
                    "path": "package.json",
                    "line": 8,
                    "anchor": "\"^2.0.0\""
                },
                "locked": "2.1.0",
                "lockedSource": {
                    "path": "package-lock.json",
                    "line": 7,
                    "anchor": "\"version\": \"2.1.0\""
                }
            }])
        );
        assert_eq!(json["scripts"][0]["source"]["line"], 3);
        assert_eq!(
            json["unverified"],
            serde_json::json!(["backendRuntime", "deployment"])
        );
    }

    #[test]
    fn uses_version_one_top_level_entries() {
        let json = report(&[
            ("package.json", r#"{"dependencies":{"vite":"^8.0.0"}}"#),
            (
                "package-lock.json",
                r#"{
  "lockfileVersion": 1,
  "dependencies": {
    "other": {"dependencies": {"vite": {"version": "6.0.0"}}},
    "vite": {"version": "8.4.2"}
  }
}"#,
            ),
        ]);

        assert_eq!(json["dependencies"][0]["locked"], "8.4.2");
        assert_eq!(json["dependencies"][0]["lockedSource"]["line"], 5);
    }

    #[test]
    fn stale_root_spec_is_marked_unverified() {
        let json = report(&[
            ("package.json", r#"{"dependencies":{"vite":"^8.0.0"}}"#),
            (
                "package-lock.json",
                r#"{
  "lockfileVersion": 2,
  "packages": {
    "": {"dependencies": {"vite": "^7.0.0"}},
    "node_modules/vite": {"version": "7.1.0"}
  },
  "dependencies": {"vite": {"version": "8.4.2"}}
}"#,
            ),
        ]);

        assert!(json["dependencies"][0].get("locked").is_none());
        assert_eq!(json["unverified"][0], "lockfileMismatch");
    }

    #[test]
    fn marks_unavailable_lockfile_and_rejects_bad_manifests() {
        assert!(build("p", &[]).is_none());
        assert!(build("p", &[("package.json".into(), "[]".into())]).is_none());
        assert!(build("p", &[("package.json".into(), "{".into())]).is_none());

        let json = report(&[("package.json", "{}"), ("package-lock.json", "{")]);
        assert_eq!(json["unverified"][0], "lockfile");
    }

    #[test]
    fn cites_static_proxy_and_output_without_exposing_a_target() {
        let json = report(&[
            ("package.json", "{}"),
            (
                "vite.config.ts",
                r#"import { defineConfig } from 'vite';
export default defineConfig({
  server: {
    proxy: {
      '/api': {
        target: 'https://user:secret@example.test',
      },
    },
  },
  build: {
    outDir: 'frontend-out',
  },
});"#,
            ),
            (
                "scripts/build-mcp-glow.mjs",
                r#"import { build } from 'esbuild';
await build({
  outDir: 'mcp-output',
});"#,
            ),
            (
                "src-tauri/tauri.conf.json",
                r#"{
  "build": {
    "frontendDist": "../dist"
  }
}"#,
            ),
        ]);

        let config = json["configurations"].as_array().unwrap();
        assert!(config.iter().any(|entry| entry["kind"] == "devApiProxy"
            && entry["source"]["line"] == 5
            && entry["source"]["anchor"] == "'/api': {"));
        assert!(config.iter().any(|entry| entry["kind"] == "buildOutput"
            && entry["detail"] == "frontend-out"
            && entry["source"]["line"] == 11));
        assert!(config.iter().any(|entry| entry["kind"] == "buildOutput"
            && entry["detail"] == "mcp-output"
            && entry["source"]["line"] == 3));
        assert!(config.iter().any(|entry| entry["kind"] == "desktop"
            && entry["detail"] == "../dist"
            && entry["source"]["line"] == 3));
        assert!(!json.to_string().contains("secret"));
        assert!(!json.to_string().contains("example.test"));
    }

    #[test]
    fn proxy_citation_uses_the_route_line_without_exposing_url_credentials() {
        for (target, expected_line) in [
            ("http://localhost:3000", Some(5)),
            ("https://user:secret@example.test", None),
            ("https://example.test?token=secret", None),
        ] {
            let vite_config = format!(
                "export default {{\n  server: {{\n    proxy: {{\n      '/mcp': 'http://localhost:4000',\n      '/api': {{target: '{target}'}},\n    }},\n  }},\n}};"
            );
            let json = report(&[("package.json", "{}"), ("vite.config.ts", &vite_config)]);
            let entry = json["configurations"]
                .as_array()
                .unwrap()
                .iter()
                .find(|entry| entry["kind"] == "devApiProxy");
            assert_eq!(
                entry.and_then(|entry| entry["source"]["line"].as_u64()),
                expected_line
            );
            assert!(!json.to_string().contains("secret"));
        }
    }

    #[test]
    fn ignores_proxy_and_build_lookalikes() {
        let json = report(&[
            ("package.json", "{}"),
            (
                "vite.config.js",
                r#"import { defineConfig } from 'vite';
const unrelated = { server: { proxy: { '/api': 'http://example.test' } } };
export default defineConfig({
  // server: { proxy: { '/api': 'http://example.test' } },
  preview: { proxy: { '/api': 'http://example.test' } },
  build: { outDir: './' + process.env.OUT },
});"#,
            ),
            (
                "scripts/build-mcp-glow.mjs",
                "const ignored = { outDir: 'other' };",
            ),
        ]);

        let config = json["configurations"].as_array().unwrap();
        assert!(config.iter().all(|entry| entry["kind"] == "config"));
    }

    #[test]
    fn discloses_findings_omitted_by_size_limits() {
        let manifest = format!(
            "{{\n  \"scripts\": {{\"dev\": \"{}\"}}\n}}",
            "x".repeat(301)
        );
        let json = report(&[("package.json", &manifest)]);

        assert_eq!(json["scripts"], serde_json::json!([]));
        assert_eq!(json["omitted"]["scripts"], 1);
        assert!(!json.to_string().contains(&"x".repeat(301)));
    }
}
