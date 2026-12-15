// Danh sách máy SSH chỉ lưu địa chỉ và tên. Phiên PTY và thông tin xác thực nằm ngoài SQLite.
use super::{error, Store};
use crate::services::terminal::SshConnection;
use rusqlite::params;
use serde::{Deserialize, Serialize};

#[derive(Serialize)]
pub struct SshProfile {
    pub id: String,
    #[serde(flatten)]
    pub connection: SshConnection,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SshBackgroundPreference {
    mode: SshBackgroundMode,
    pub(crate) profile_ids: Vec<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
enum SshBackgroundMode {
    All,
    Off,
    Selected,
}

impl Store {
    pub(crate) fn background_ssh_targets(&self, settings: &serde_json::Value) -> Result<Option<Vec<SshConnection>>, String> {
        let Some(value) = settings.get("sshBackground") else { return Ok(None); };
        let preference: SshBackgroundPreference = serde_json::from_value(value.clone()).map_err(error)?;
        match preference.mode {
            SshBackgroundMode::All => Ok(None),
            SshBackgroundMode::Off => Ok(Some(Vec::new())),
            SshBackgroundMode::Selected => Ok(Some(self.ssh_profiles()?.into_iter()
                .filter(|profile| preference.profile_ids.contains(&profile.id))
                .map(|profile| profile.connection).collect())),
        }
    }

    pub fn ssh_profiles(&self) -> Result<Vec<SshProfile>, String> {
        let connection = self.lock()?;
        let mut statement = connection
            .prepare("SELECT id, name, host, username, port FROM ssh_profiles ORDER BY rowid")
            .map_err(error)?;
        let profiles = statement.query_map([], |row| Ok(SshProfile {
            id: row.get(0)?,
            connection: SshConnection {
                name: row.get(1)?, host: row.get(2)?, username: row.get(3)?, port: row.get(4)?,
            },
        })).map_err(error)?;
        profiles.collect::<Result<Vec<_>, _>>().map_err(error)
    }

    pub fn remember_ssh(&self, mut connection: SshConnection) -> Result<SshConnection, String> {
        connection.validate()?;
        let database = self.lock()?;
        let id = uuid::Uuid::new_v4().to_string();
        database.execute(
            "INSERT INTO ssh_profiles (id, name, host, username, port) VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(host, username, port) DO NOTHING",
            params![id, connection.name, connection.host, connection.username, connection.port],
        ).map_err(error)?;
        connection.name = database.query_row(
            "SELECT name FROM ssh_profiles WHERE host=?1 AND username=?2 AND port=?3",
            params![connection.host, connection.username, connection.port], |row| row.get(0),
        ).map_err(error)?;
        Ok(connection)
    }

    pub fn delete_ssh_profile(&self, id: &str) -> Result<(), String> {
        super::valid_id(id)?;
        self.lock()?.execute("DELETE FROM ssh_profiles WHERE id=?1", [id]).map_err(error)?;
        Ok(())
    }

    pub fn rename_ssh_profile(&self, id: &str, name: &str) -> Result<(), String> {
        super::valid_id(id)?;
        let name = SshConnection::validated_name(name)?;
        let rows = self.lock()?.execute(
            "UPDATE ssh_profiles SET name=?2 WHERE id=?1", params![id, name],
        ).map_err(error)?;
        if rows == 0 { return Err("Select an SSH server.".into()); }
        Ok(())
    }
}

#[cfg(test)]
#[test]
fn ssh_profiles_survive_reopen_and_reconnect_keeps_renamed_profile() {
    let directory = std::env::temp_dir().join(format!("apex-ssh-profiles-{}", uuid::Uuid::new_v4()));
    let connection = SshConnection {
        name: "Original".into(), host: "192.0.2.10".into(), username: "deploy".into(), port: 2222,
    };
    let id;
    {
        let store = Store::open(directory.clone()).unwrap();
        store.remember_ssh(connection.clone()).unwrap();
        id = store.ssh_profiles().unwrap()[0].id.clone();
        store.rename_ssh_profile(&id, "Renamed").unwrap();
    }
    {
        let store = Store::open(directory.clone()).unwrap();
        assert_eq!(store.remember_ssh(connection).unwrap().name, "Renamed");
        let profiles = store.ssh_profiles().unwrap();
        assert_eq!(profiles.len(), 1);
        assert_eq!(profiles[0].id, id);
        assert_eq!(profiles[0].connection.port, 2222);
        store.delete_ssh_profile(&id).unwrap();
    }
    {
        let store = Store::open(directory.clone()).unwrap();
        assert!(store.ssh_profiles().unwrap().is_empty());
    }
    std::fs::remove_dir_all(directory).unwrap();
}
