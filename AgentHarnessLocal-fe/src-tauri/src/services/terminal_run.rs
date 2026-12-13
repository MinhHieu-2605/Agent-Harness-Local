// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Run tạo box mới; không có đường thực thi fallback ngoài box ===
use super::{shell_path, TerminalMeta, Terminals};
use crate::{config::TERMINAL_CODE_BYTES, services::code_sandbox::CodeSandbox};
use std::os::unix::fs::PermissionsExt;
use std::path::PathBuf;
fn executable(name: &str) -> Option<PathBuf> {
    std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default())
        .map(|dir| dir.join(name))
        .find(|path| {
            path.metadata()
                .is_ok_and(|m| m.is_file() && m.permissions().mode() & 0o111 != 0)
        })
}
impl Terminals {
    pub fn run_code(
        &self,
        project_id: Option<String>,
        cwd: PathBuf,
        language: &str,
        code: &str,
    ) -> Result<TerminalMeta, String> {
        if code.trim().is_empty() || code.len() > TERMINAL_CODE_BYTES || code.contains('\0') {
            return Err("Code is empty, invalid or exceeds the run limit.".into());
        }
        let bwrap =
            executable("bwrap").ok_or("Install Bubblewrap to run code in a separate box.")?;
        let (shell, extension, runtime) = match language.to_ascii_lowercase().as_str() {
            "python" | "py" => (
                "bash",
                "py",
                executable("python3").ok_or("Python 3 is not installed.")?,
            ),
            "bash" | "sh" | "shell" => (
                "bash",
                "sh",
                shell_path("bash").ok_or("Bash is not installed.")?,
            ),
            "powershell" | "ps1" | "pwsh" => (
                "powershell",
                "ps1",
                shell_path("powershell").ok_or("PowerShell is not installed.")?,
            ),
            "javascript" | "js" | "node" => (
                "bash",
                "js",
                executable("node").ok_or("Node.js is not installed.")?,
            ),
            _ => return Err("Run supports Python, Bash, PowerShell and JavaScript.".into()),
        };
        let sandbox = CodeSandbox::prepare(project_id.as_ref().map(|_| cwd.as_path()))?;
        let script = sandbox.script(extension, code)?;
        let command = sandbox.command(&bwrap, &runtime, shell, extension, &script)?;
        let session = self.spawn(project_id, sandbox.workspace.clone(), shell, command, true)?;
        let meta = session.metadata();
        match session.cleanup.lock() {
            Ok(mut cleanup) => {
                *cleanup = Some(Box::new(sandbox));
            }
            Err(_) => {
                session.terminate();
                let _ = self.close(&meta.id, true);
                return Err("Code box cleanup is unavailable.".into());
            }
        }
        Ok(meta)
    }
    /// Only the native agent executor calls this after consuming a matching permit.
    pub fn run_agent_code(
        &self,
        project: Option<&std::path::Path>,
        private: &[PathBuf],
        shell: &str,
        code: &str,
    ) -> Result<TerminalMeta, String> {
        let bwrap = executable("bwrap").ok_or("Install Bubblewrap to run agent commands.")?;
        let extension = match shell {
            "bash" => "sh",
            "powershell" => "ps1",
            _ => return Err("Unsupported agent shell".into()),
        };
        let runtime = shell_path(shell).ok_or("Agent shell is unavailable")?;
        let sandbox = CodeSandbox::prepare_agent_box(project, private)?;
        let script = sandbox.script(extension, code)?;
        let command = sandbox.command(&bwrap, &runtime, shell, extension, &script)?;
        let session = self.spawn(None, sandbox.workspace.clone(), shell, command, true)?;
        let meta = session.metadata();
        let attached = match session.cleanup.lock() {
            Ok(mut cleanup) => {
                *cleanup = Some(Box::new(sandbox));
                true
            }
            Err(_) => false,
        };
        if !attached {
            session.terminate();
            let _ = self.close(&meta.id, true);
            return Err("Agent box cleanup unavailable".into());
        }
        Ok(meta)
    }
    #[cfg(test)]
    pub fn run_directory(&self, id: &str) -> PathBuf {
        PathBuf::from(self.get(id).unwrap().metadata().cwd)
            .parent()
            .unwrap()
            .to_path_buf()
    }
    #[cfg(test)]
    pub fn run_file_count(&self) -> usize {
        self.sessions
            .lock()
            .unwrap()
            .values()
            .filter(|session| session.cleanup.lock().is_ok_and(|guard| guard.is_some()))
            .count()
    }
}
