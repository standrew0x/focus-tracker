use crate::model::Observation;
pub fn now() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

#[cfg(windows)]
mod native {
    use super::*;
    use std::ffi::c_void;
    use std::sync::OnceLock;
    type Handle = *mut c_void;
    #[repr(C)]
    struct LastInput {
        size: u32,
        time: u32,
    }
    #[repr(C)]
    #[derive(Clone, Copy)]
    struct MagColorEffect {
        transform: [f32; 25],
    }
    #[link(name = "user32")]
    extern "system" {
        fn GetForegroundWindow() -> Handle;
        fn GetWindowThreadProcessId(window: Handle, pid: *mut u32) -> u32;
        fn GetWindowTextW(window: Handle, text: *mut u16, len: i32) -> i32;
        fn GetLastInputInfo(info: *mut LastInput) -> i32;
        fn OpenInputDesktop(flags: u32, inherit: i32, access: u32) -> Handle;
        fn GetUserObjectInformationW(
            object: Handle,
            index: i32,
            info: *mut c_void,
            len: u32,
            needed: *mut u32,
        ) -> i32;
        fn CloseDesktop(desktop: Handle) -> i32;
    }
    #[link(name = "Magnification")]
    extern "system" {
        fn MagInitialize() -> i32;
        fn MagUninitialize() -> i32;
        fn MagGetFullscreenColorEffect(effect: *mut MagColorEffect) -> i32;
        fn MagSetFullscreenColorEffect(effect: *const MagColorEffect) -> i32;
    }
    const IDENTITY: MagColorEffect = MagColorEffect {
        transform: [
            1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0,
            0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0,
        ],
    };
    const GRAYSCALE: MagColorEffect = MagColorEffect {
        // Windows applies this matrix by columns. These luminance weights
        // preserve perceived brightness while removing chroma.
        transform: [
            0.2126, 0.2126, 0.2126, 0.0, 0.0, 0.7152, 0.7152, 0.7152, 0.0, 0.0, 0.0722, 0.0722,
            0.0722, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0,
        ],
    };
    pub struct ScreenColor {
        initialized: bool,
        active: bool,
        previous: MagColorEffect,
    }
    impl Default for ScreenColor {
        fn default() -> Self {
            Self {
                initialized: false,
                active: false,
                previous: IDENTITY,
            }
        }
    }
    impl ScreenColor {
        pub fn active(&self) -> bool {
            self.active
        }
        pub fn set_grayscale(&mut self, enabled: bool) -> Result<(), String> {
            if enabled == self.active {
                return Ok(());
            }
            unsafe {
                if enabled {
                    if MagInitialize() == 0 {
                        return Err("Windows could not initialize the screen color filter".into());
                    }
                    self.initialized = true;
                    let mut previous = IDENTITY;
                    if MagGetFullscreenColorEffect(&mut previous) == 0 {
                        MagUninitialize();
                        self.initialized = false;
                        return Err("Windows could not read the current screen color filter".into());
                    }
                    if MagSetFullscreenColorEffect(&GRAYSCALE) == 0 {
                        MagUninitialize();
                        self.initialized = false;
                        return Err("Windows could not make the screen black and white".into());
                    }
                    self.previous = previous;
                    self.active = true;
                } else {
                    if MagSetFullscreenColorEffect(&self.previous) == 0 {
                        return Err("Windows could not restore the previous screen colors".into());
                    }
                    self.active = false;
                    if self.initialized {
                        MagUninitialize();
                        self.initialized = false;
                    }
                }
            }
            Ok(())
        }
        pub fn shutdown(&mut self) {
            let _ = self.set_grayscale(false);
            if self.initialized {
                unsafe {
                    MagUninitialize();
                }
                self.initialized = false;
            }
        }
    }
    impl Drop for ScreenColor {
        fn drop(&mut self) {
            self.shutdown();
        }
    }
    #[link(name = "kernel32")]
    extern "system" {
        fn OpenProcess(access: u32, inherit: i32, pid: u32) -> Handle;
        fn QueryFullProcessImageNameW(
            process: Handle,
            flags: u32,
            text: *mut u16,
            len: *mut u32,
        ) -> i32;
        fn CloseHandle(handle: Handle) -> i32;
        fn GetTickCount64() -> u64;
        fn CreateMutexW(attributes: *const c_void, owner: i32, name: *const u16) -> Handle;
        fn GetLastError() -> u32;
        fn CreateEventW(
            attributes: *const c_void,
            manual_reset: i32,
            initial_state: i32,
            name: *const u16,
        ) -> Handle;
        fn SetEvent(event: Handle) -> i32;
        fn WaitForSingleObject(object: Handle, milliseconds: u32) -> u32;
    }
    fn instance_name() -> &'static str {
        if cfg!(feature = "test-instance") {
            "Local\\FocusTrackerDesktop-stress-test"
        } else {
            "Local\\FocusTrackerDesktop-0.1"
        }
    }
    fn activation_event() -> Handle {
        static EVENT: OnceLock<usize> = OnceLock::new();
        *EVENT.get_or_init(|| {
            let name: Vec<u16> = format!("{}-activate", instance_name())
                .encode_utf16()
                .chain(Some(0))
                .collect();
            // An auto-reset event also retains a launch request received while
            // the resident app is still starting. Keep it for the process lifetime.
            unsafe { CreateEventW(std::ptr::null(), 0, 0, name.as_ptr()) as usize }
        }) as Handle
    }
    pub fn activation_requested() -> bool {
        let event = activation_event();
        !event.is_null() && unsafe { WaitForSingleObject(event, 0) == 0 }
    }
    pub fn single_instance() -> bool {
        unsafe {
            let activation = activation_event();
            let name: Vec<u16> = instance_name().encode_utf16().chain(Some(0)).collect();
            let handle = CreateMutexW(std::ptr::null(), 0, name.as_ptr());
            // Keep the kernel mutex alive for the lifetime of this process.
            if !handle.is_null() && GetLastError() == 183 {
                // The resident app must restore its window through Tauri. Raw
                // ShowWindow bypasses Tao's visibility flag: a reopened window
                // can then remain visible when hide() is requested again.
                if !activation.is_null() {
                    SetEvent(activation);
                }
                CloseHandle(handle);
                return false;
            }
            !handle.is_null()
        }
    }
    pub fn sample(detailed: bool) -> Observation {
        unsafe {
            let at = now();
            let desktop = OpenInputDesktop(0, 0, 1); // DESKTOP_READOBJECTS; does not switch desktops.
            let mut desktop_name = [0u16; 256];
            let mut needed = 0;
            let available = if desktop.is_null() {
                false
            } else {
                let ok = GetUserObjectInformationW(
                    desktop,
                    2,
                    desktop_name.as_mut_ptr().cast(),
                    512,
                    &mut needed,
                ) != 0;
                CloseDesktop(desktop);
                let end = desktop_name.iter().position(|&x| x == 0).unwrap_or(256);
                ok && String::from_utf16_lossy(&desktop_name[..end]).eq_ignore_ascii_case("Default")
            };
            let mut info = LastInput {
                size: std::mem::size_of::<LastInput>() as u32,
                time: 0,
            };
            let input_ok = GetLastInputInfo(&mut info) != 0;
            let idle_ms = (GetTickCount64() as u32).wrapping_sub(info.time) as i64;
            let mut observation = Observation {
                at,
                process: None,
                title: None,
                idle_ms,
                available: available && input_ok,
            };
            if !observation.available {
                return observation;
            }
            let window = GetForegroundWindow();
            if window.is_null() {
                return observation;
            }
            let mut pid = 0;
            GetWindowThreadProcessId(window, &mut pid);
            let handle = OpenProcess(0x1000, 0, pid); // PROCESS_QUERY_LIMITED_INFORMATION
            let mut path = [0u16; 32768];
            let mut len = path.len() as u32;
            if !handle.is_null() {
                if QueryFullProcessImageNameW(handle, 0, path.as_mut_ptr(), &mut len) != 0 {
                    let full = String::from_utf16_lossy(&path[..len as usize]);
                    observation.process = full.rsplit('\\').next().map(|s| s.to_lowercase());
                }
                CloseHandle(handle);
            }
            if observation.process.is_none() {
                observation.process = Some("unknown-process".into());
            }
            if detailed {
                let mut title = [0u16; 1024];
                let len = GetWindowTextW(window, title.as_mut_ptr(), 1024);
                if len > 0 {
                    observation.title = Some(String::from_utf16_lossy(&title[..len as usize]));
                }
            }
            observation
        }
    }
    pub fn set_startup(enabled: bool) -> Result<(), String> {
        use winreg::{enums::*, RegKey};
        let value_name = if cfg!(feature = "test-instance") {
            "FocusTrackerStressTest"
        } else {
            "FocusTracker"
        };
        let key = RegKey::predef(HKEY_CURRENT_USER)
            .open_subkey_with_flags(
                "Software\\Microsoft\\Windows\\CurrentVersion\\Run",
                KEY_SET_VALUE,
            )
            .map_err(|e| e.to_string())?;
        if enabled {
            let path = std::env::current_exe().map_err(|e| e.to_string())?;
            key.set_value(value_name, &format!("\"{}\" --background", path.display()))
                .map_err(|e| e.to_string())
        } else {
            match key.delete_value(value_name) {
                Ok(()) => Ok(()),
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
                Err(e) => Err(e.to_string()),
            }
        }
    }
}
#[cfg(windows)]
pub use native::*;
#[cfg(not(windows))]
pub fn sample(_: bool) -> Observation {
    Observation {
        at: now(),
        process: None,
        title: None,
        idle_ms: 0,
        available: false,
    }
}
#[cfg(not(windows))]
pub fn single_instance() -> bool {
    true
}
#[cfg(not(windows))]
pub fn activation_requested() -> bool {
    false
}
#[cfg(not(windows))]
pub fn set_startup(_: bool) -> Result<(), String> {
    Err("Startup is supported on Windows only".into())
}
#[cfg(not(windows))]
#[derive(Default)]
pub struct ScreenColor;
#[cfg(not(windows))]
impl ScreenColor {
    pub fn active(&self) -> bool {
        false
    }
    pub fn set_grayscale(&mut self, enabled: bool) -> Result<(), String> {
        if enabled {
            Err("Black and white mode is supported on Windows only".into())
        } else {
            Ok(())
        }
    }
    pub fn shutdown(&mut self) {}
}

#[cfg(all(test, windows))]
mod screen_color_tests {
    use super::ScreenColor;

    #[test]
    #[ignore = "briefly changes the visible Windows desktop"]
    fn grayscale_roundtrip_restores_color() {
        let mut color = ScreenColor::default();
        color.set_grayscale(true).unwrap();
        assert!(color.active());
        std::thread::sleep(std::time::Duration::from_millis(250));
        color.set_grayscale(false).unwrap();
        assert!(!color.active());
    }
}
