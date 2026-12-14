// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Box Linux mỗi lần chạy: workspace sao chép, root/mạng/PID riêng ===
use super::{code_mode::Language, code_snapshot};
use crate::config::{
    CODE_BOX_CACHE, CODE_BOX_ORPHAN_GRACE_SECS, CODE_BOX_PYTHON_ALIAS, CODE_BOX_SYSTEM_PYTHON3,
    CODE_MODE_JAVA_OPTIONS, TERMINAL_SHELL_GATE,
};
use portable_pty::CommandBuilder;
use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};
use std::{
    fs::{self, OpenOptions},
    io::Write,
    path::{Path, PathBuf},
};
pub struct CodeSandbox {
    pub directory: PathBuf,
    pub workspace: PathBuf,
    control: PathBuf,
}
impl Drop for CodeSandbox {
    fn drop(&mut self) {
        remove_box(&self.directory);
    }
}
fn remove_box(root: &Path) {
    let mut pending = vec![root.to_path_buf()];
    while let Some(path) = pending.pop() {
        if !fs::symlink_metadata(&path)
            .is_ok_and(|meta| meta.is_dir() && !meta.file_type().is_symlink())
        {
            continue;
        }
        let _ = fs::set_permissions(&path, fs::Permissions::from_mode(0o700));
        if let Ok(entries) = fs::read_dir(&path) {
            for entry in entries.flatten() {
                if entry.file_type().is_ok_and(|kind| kind.is_dir()) {
                    pending.push(entry.path());
                }
            }
        }
    }
    let _ = fs::remove_dir_all(root);
}

fn cache_root() -> Result<PathBuf, String> {
    let home = std::env::var_os("HOME").ok_or("A home directory is required for the box cache.")?;
    let root = PathBuf::from(home).join(CODE_BOX_CACHE);
    fs::create_dir_all(&root).map_err(|e| e.to_string())?;
    fs::set_permissions(&root, fs::Permissions::from_mode(0o700)).map_err(|e| e.to_string())?;
    root.canonicalize().map_err(|e| e.to_string())
}
fn process_stamp(pid: u32) -> Option<String> {
    let stat = fs::read_to_string(format!("/proc/{pid}/stat")).ok()?;
    stat.rsplit_once(") ")?
        .1
        .split_whitespace()
        .nth(19)
        .map(String::from)
}
pub fn cleanup_stale() {
    let Ok(root) = cache_root() else {
        return;
    };
    let Ok(entries) = fs::read_dir(root) else {
        return;
    };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if !name
            .strip_prefix("box-")
            .is_some_and(|id| uuid::Uuid::parse_str(id).is_ok())
            || !entry.file_type().is_ok_and(|kind| kind.is_dir())
        {
            continue;
        }
        let path = entry.path();
        let owner = fs::read(path.join("owner.json"))
            .ok()
            .and_then(|bytes| serde_json::from_slice::<serde_json::Value>(&bytes).ok());
        let dead = if let Some(owner) = owner {
            let pid = owner["pid"].as_u64().unwrap_or(0) as u32;
            owner["stamp"]
                .as_str()
                .is_none_or(|stamp| process_stamp(pid).as_deref() != Some(stamp))
        } else {
            entry
                .metadata()
                .ok()
                .and_then(|m| m.modified().ok())
                .and_then(|time| time.elapsed().ok())
                .is_some_and(|age| age.as_secs() > CODE_BOX_ORPHAN_GRACE_SECS)
        };
        if dead {
            remove_box(&path);
        }
    }
}
impl CodeSandbox {
    pub fn prepare(project: Option<&Path>) -> Result<Self, String> {
        Self::prepare_box(project, None)
    }
    pub fn prepare_agent_box(project: Option<&Path>, private: &[PathBuf]) -> Result<Self, String> {
        Self::prepare_box(project, Some(private))
    }
    fn prepare_box(project: Option<&Path>, private: Option<&[PathBuf]>) -> Result<Self, String> {
        let cache = cache_root()?;
        let directory = cache.join(format!("box-{}", uuid::Uuid::new_v4()));
        fs::create_dir(&directory).map_err(|e| e.to_string())?;
        let sandbox = Self {
            workspace: directory.join("workspace"),
            control: directory.join("control"),
            directory,
        };
        fs::set_permissions(&sandbox.directory, fs::Permissions::from_mode(0o700))
            .map_err(|e| e.to_string())?;
        fs::write(
            sandbox.directory.join("owner.json"),
            serde_json::json!({"pid":std::process::id(),"stamp":process_stamp(std::process::id())})
                .to_string(),
        )
        .map_err(|e| e.to_string())?;
        for path in [&sandbox.workspace, &sandbox.control] {
            fs::create_dir(path).map_err(|e| e.to_string())?;
            fs::set_permissions(path, fs::Permissions::from_mode(0o700))
                .map_err(|e| e.to_string())?;
        }
        if let Some(project) = project {
            if let Some(private) = private {
                code_snapshot::copy_agent_project(project, &sandbox.workspace, &cache, private)?;
            } else {
                code_snapshot::copy_project(project, &sandbox.workspace, &cache)?;
            }
        }
        let (uid, gid) = unsafe { (libc::geteuid(), libc::getegid()) };
        fs::write(
            sandbox.control.join("passwd"),
            format!("sandbox:x:{uid}:{gid}:Sandbox:/home/sandbox:/bin/bash\n"),
        )
        .map_err(|e| e.to_string())?;
        fs::write(sandbox.control.join("group"), format!("sandbox:x:{gid}:\n"))
            .map_err(|e| e.to_string())?;
        Ok(sandbox)
    }
    pub fn script(&self, extension: &str, code: &str) -> Result<PathBuf, String> {
        let name = format!(".apex-run-{}.{extension}", uuid::Uuid::new_v4());
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .mode(0o600)
            .open(self.workspace.join(&name))
            .map_err(|e| e.to_string())?;
        file.write_all(code.as_bytes()).map_err(|e| e.to_string())?;
        Ok(PathBuf::from("/workspace").join(name))
    }
    pub fn command(
        &self,
        bwrap: &Path,
        runtime: &Path,
        shell: &str,
        extension: &str,
        script: &Path,
    ) -> Result<CommandBuilder, String> {
        self.box_command(bwrap, runtime, shell, extension, script, None)
    }
    pub(super) fn orchestration_command(
        &self, bwrap: &Path, runtime: &Path, language: Language, source: &str,
    ) -> Result<(std::process::Command, fs::File), String> {
        let (extension, script) = match language {
            Language::Python => {
                fs::write(self.control.join("worker.py"), include_str!("code_mode_worker.py"))
                    .map_err(|error| error.to_string())?;
                ("py", "worker.py")
            }
            Language::Java => ("java", "Main.java"),
        };
        let program = match language {
            Language::Python => "program.py",
            Language::Java => script,
        };
        fs::write(self.control.join(program), source).map_err(|error| error.to_string())?;
        let trace_file = OpenOptions::new().read(true).write(true).create_new(true).mode(0o600)
            .open(self.control.join("trace.jsonl")).map_err(|error| error.to_string())?;
        let script = Path::new("/run/apex-runtime").join(script);
        let builder = self.box_command(bwrap, runtime, "bash", extension, &script, Some(language))?;
        let argv = builder.get_argv();
        let mut command = std::process::Command::new(&argv[0]);
        command.args(&argv[1..]).env_clear();
        Ok((command, trace_file))
    }
    fn box_command(
        &self, bwrap: &Path, runtime: &Path, shell: &str, extension: &str,
        script: &Path, orchestration: Option<Language>,
    ) -> Result<CommandBuilder, String> {
        let runtime = runtime.canonicalize().map_err(|e| e.to_string())?;
        let mut command = if orchestration.is_some() {
            CommandBuilder::new(bwrap)
        } else {
            let mut command = CommandBuilder::new("/bin/sh");
            command.args(["-c", TERMINAL_SHELL_GATE, "apex-box"]);
            command.arg(bwrap);
            command
        };
        command.args([
            "--unshare-all",
            "--die-with-parent",
            "--new-session",
            "--cap-drop",
            "ALL",
            "--clearenv",
            "--ro-bind",
            "/usr",
            "/usr",
            "--symlink",
            "usr/bin",
            "/bin",
            "--symlink",
            "usr/sbin",
            "/sbin",
            "--symlink",
            "usr/lib",
            "/lib",
        ]);
        if Path::new("/usr/lib64").exists() {
            command.args(["--symlink", "usr/lib64", "/lib64"]);
        }
        command.args([
            "--proc",
            "/proc",
            "--remount-ro",
            "/proc",
            "--dev",
            "/dev",
        ]);
        if orchestration.is_some() {
            command.args(["--size", &crate::config::CODE_MODE_TEMP_BYTES.to_string()]);
        }
        command.args([
            "--tmpfs",
            "/tmp",
            "--dir",
            "/home/sandbox",
            "--dir",
            "/etc",
            "--dir",
            "/run/apex-runtime",
            "--hostname",
            "apex-code-box",
        ]);
        command.arg(if orchestration.is_some() { "--ro-bind" } else { "--bind" });
        command.arg(&self.workspace);
        command.arg("/workspace");
        if let Some(language) = orchestration {
            let sources: &[&str] = match language {
                Language::Python => &["worker.py", "program.py"],
                Language::Java => &["Main.java"],
            };
            for source in sources {
                command.arg("--ro-bind");
                command.arg(self.control.join(source));
                command.arg(format!("/run/apex-runtime/{source}"));
            }
            if matches!(language, Language::Python) {
                command.arg("--bind");
                command.arg(self.control.join("trace.jsonl"));
                command.arg("/run/apex-runtime/trace.jsonl");
            }
        }
        for name in ["passwd", "group"] {
            command.arg("--ro-bind");
            command.arg(self.control.join(name));
            command.arg(format!("/etc/{name}"));
        }
        command.args(["--ro-bind-try", "/etc/localtime", "/etc/localtime"]);
        let name = match extension {
            "py" => "python3",
            "js" => "node",
            "ps1" => "pwsh",
            _ => "bash",
        };
        let inside = if matches!(orchestration, Some(Language::Java)) {
            command.arg("--ro-bind");
            command.arg(&runtime);
            command.arg("/run/apex-java");
            // Debian and Ubuntu JDKs link their VM configuration into /etc.
            if let Ok(config) = fs::read_link(runtime.join("lib/jvm.cfg")) {
                if let Some(directory) = config.parent().filter(|dir| {
                    dir.parent() == Some(Path::new("/etc"))
                        && fs::symlink_metadata(dir).is_ok_and(|metadata| metadata.is_dir())
                        && dir.file_name().and_then(|name| name.to_str()).is_some_and(|name| {
                            name.starts_with("java-") && name.ends_with("-openjdk")
                        })
                }) {
                    command.arg("--ro-bind-try");
                    command.arg(directory);
                    command.arg(directory);
                }
            }
            PathBuf::from("/run/apex-java/bin/java")
        } else if shell == "powershell" {
            command.arg("--ro-bind");
            command.arg(
                runtime
                    .parent()
                    .ok_or("PowerShell runtime directory is unavailable.")?,
            );
            command.arg("/run/apex-powershell");
            PathBuf::from("/run/apex-powershell/pwsh")
        } else {
            let inside = PathBuf::from("/run/apex-runtime").join(name);
            command.arg("--ro-bind");
            command.arg(&runtime);
            command.arg(&inside);
            inside
        };
        // Bash snippets commonly use `python`; Linux distributions may only ship
        // `python3`. Expose a name in the private box rather than rewriting code
        // or creating any executable/alias in the host filesystem.
        let python = if extension == "py" {
            Some(inside.as_path())
        } else if Path::new(CODE_BOX_SYSTEM_PYTHON3).is_file() {
            Some(Path::new(CODE_BOX_SYSTEM_PYTHON3))
        } else {
            None
        };
        if let Some(python) = python {
            command.arg("--symlink");
            command.arg(python);
            command.arg(CODE_BOX_PYTHON_ALIAS);
        }
        for (key, value) in [
            (
                "PATH",
                "/run/apex-runtime:/run/apex-powershell:/usr/local/bin:/usr/bin:/bin",
            ),
            ("HOME", "/home/sandbox"),
            ("USER", "sandbox"),
            ("LOGNAME", "sandbox"),
            ("LANG", "C.UTF-8"),
            ("TERM", "xterm-256color"),
            ("TERM_PROGRAM", "ApexLocalBox"),
            ("TMPDIR", "/tmp"),
            ("PYTHONPATH", "/workspace"),
            ("NODE_PATH", "/workspace/node_modules"),
            ("POWERSHELL_TELEMETRY_OPTOUT", "1"),
            ("DOTNET_SYSTEM_GLOBALIZATION_INVARIANT", "1"),
        ] {
            command.args(["--setenv", key, value]);
        }
        command.args(["--chdir", "/workspace", "--"]);
        command.arg(inside);
        match extension {
            "py" => {
                command.arg("-u");
                if orchestration.is_some() { command.arg("-I"); }
            }
            "java" => command.args(CODE_MODE_JAVA_OPTIONS),
            "ps1" => {
                command.args(["-NoLogo", "-NoProfile", "-File"]);
            }
            _ => {}
        }
        command.arg(script);
        if matches!(orchestration, Some(Language::Python)) { command.arg("/run/apex-runtime/program.py"); }
        Ok(command)
    }
}
