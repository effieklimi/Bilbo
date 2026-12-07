use std::path::Path;
use tauri_plugin_fs::FsExt;

/// Upgrade the original, shallow diary-folder grant only for the pinned directory.
/// All paths must already be accessible as entries of the selected workspace.
fn allow_pinned_directory(scope: &tauri::fs::Scope, workspace: &Path) -> Result<(), String> {
    let workspace = workspace
        .canonicalize()
        .map_err(|_| "The diary folder is unavailable. Choose it again.".to_string())?;
    let pinned = workspace.join("pinned");
    if !scope.is_allowed(&workspace) || !scope.is_allowed(&pinned) {
        return Err("Choose the diary folder before opening pinned notes.".into());
    }

    match std::fs::symlink_metadata(&pinned) {
        Ok(metadata) if metadata.file_type().is_symlink() || !metadata.is_dir() => {
            return Err(
                "The pinned notes path must be a folder, not a file or symbolic link.".into(),
            );
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(_) => return Err("The pinned notes folder could not be checked.".into()),
        _ => {}
    }

    scope
        .allow_directory(&pinned, false)
        .map_err(|_| "The pinned notes folder could not be enabled.".into())
}

#[tauri::command]
pub fn prepare_pinned_notes(
    window: tauri::WebviewWindow,
    workspace_path: String,
) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Pinned notes are only available in the main window.".into());
    }
    allow_pinned_directory(&window.fs_scope(), Path::new(&workspace_path))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;
    use tauri::test::mock_app;
    use tauri::utils::config::FsScope;

    struct TestDirectory(PathBuf);

    impl TestDirectory {
        fn new() -> Self {
            let path = std::env::temp_dir().join(format!("bilbo-scope-{}", uuid::Uuid::new_v4()));
            std::fs::create_dir(&path).unwrap();
            Self(path.canonicalize().unwrap())
        }
    }

    impl Drop for TestDirectory {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn existing_shallow_grant_can_create_read_save_and_rename_pinned_notes() {
        let app = mock_app();
        let scope = tauri::fs::Scope::new(&app, &FsScope::default()).unwrap();
        let workspace = TestDirectory::new();
        scope.allow_directory(&workspace.0, false).unwrap();
        let pinned = workspace.0.join("pinned");
        let note = pinned.join("Untitled.md");
        assert!(scope.is_allowed(&pinned));
        assert!(!scope.is_allowed(&note)); // The reported failure with the old grant.

        allow_pinned_directory(&scope, &workspace.0).unwrap();
        assert!(!pinned.exists()); // Scope preparation does not create user files.
        std::fs::create_dir(&pinned).unwrap();
        assert!(scope.is_allowed(&note));
        std::fs::write(&note, "first thought").unwrap();
        assert_eq!(std::fs::read_to_string(&note).unwrap(), "first thought");
        std::fs::write(&note, "saved thought").unwrap();
        let renamed = pinned.join("Ideas.md");
        assert!(scope.is_allowed(&renamed));
        std::fs::rename(&note, &renamed).unwrap();
        assert_eq!(std::fs::read_to_string(&renamed).unwrap(), "saved thought");
        allow_pinned_directory(&scope, &workspace.0).unwrap(); // Safe on restore/retry.
        assert!(!scope.is_allowed(workspace.0.join("other/note.md")));
        assert!(!scope.is_allowed(pinned.join("nested/note.md")));
    }

    #[test]
    fn unselected_folders_cannot_expand_the_scope() {
        let app = mock_app();
        let scope = tauri::fs::Scope::new(&app, &FsScope::default()).unwrap();
        let workspace = TestDirectory::new();
        assert!(allow_pinned_directory(&scope, &workspace.0).is_err());
        assert!(!scope.is_allowed(workspace.0.join("pinned/Untitled.md")));
    }

    #[test]
    fn explicit_denials_remain_denied() {
        let app = mock_app();
        let scope = tauri::fs::Scope::new(&app, &FsScope::default()).unwrap();
        let workspace = TestDirectory::new();
        scope.allow_directory(&workspace.0, false).unwrap();
        scope
            .forbid_directory(workspace.0.join("pinned"), true)
            .unwrap();
        assert!(allow_pinned_directory(&scope, &workspace.0).is_err());
        assert!(!scope.is_allowed(workspace.0.join("pinned/Untitled.md")));
    }

    #[cfg(unix)]
    #[test]
    fn symlinks_cannot_redirect_the_pinned_directory() {
        let app = mock_app();
        let scope = tauri::fs::Scope::new(&app, &FsScope::default()).unwrap();
        let workspace = TestDirectory::new();
        scope.allow_directory(&workspace.0, false).unwrap();
        // The target entry is allowed, but its contents have not been granted.
        let target = workspace.0.join("other");
        std::fs::create_dir(&target).unwrap();
        std::os::unix::fs::symlink(&target, workspace.0.join("pinned")).unwrap();
        assert!(allow_pinned_directory(&scope, &workspace.0).is_err());
        assert!(!scope.is_allowed(target.join("Untitled.md")));
    }
}
