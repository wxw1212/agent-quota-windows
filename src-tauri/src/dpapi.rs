#[cfg(windows)]
pub fn protect_string(plain: &str) -> Result<String, String> {
    use base64::{engine::general_purpose::STANDARD, Engine};
    use windows::Win32::Foundation::{LocalFree, HLOCAL};
    use windows::Win32::Security::Cryptography::{
        CryptProtectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };

    let mut bytes = plain.as_bytes().to_vec();
    let in_blob = CRYPT_INTEGER_BLOB {
        cbData: bytes.len() as u32,
        pbData: bytes.as_mut_ptr(),
    };
    let mut out_blob = CRYPT_INTEGER_BLOB::default();

    unsafe {
        CryptProtectData(
            &in_blob,
            None,
            None,
            None,
            None,
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut out_blob,
        )
        .map_err(|e| format!("CryptProtectData failed: {e}"))?;

        let slice = std::slice::from_raw_parts(out_blob.pbData, out_blob.cbData as usize);
        let encoded = STANDARD.encode(slice);
        let _ = LocalFree(HLOCAL(out_blob.pbData as *mut _));
        Ok(encoded)
    }
}

#[cfg(windows)]
pub fn unprotect_string(encoded: &str) -> Result<String, String> {
    use base64::{engine::general_purpose::STANDARD, Engine};
    use windows::Win32::Foundation::{LocalFree, HLOCAL};
    use windows::Win32::Security::Cryptography::{
        CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };

    let mut raw = STANDARD
        .decode(encoded)
        .map_err(|e| format!("Base64 decode failed: {e}"))?;
    let in_blob = CRYPT_INTEGER_BLOB {
        cbData: raw.len() as u32,
        pbData: raw.as_mut_ptr(),
    };
    let mut out_blob = CRYPT_INTEGER_BLOB::default();

    unsafe {
        CryptUnprotectData(
            &in_blob,
            None,
            None,
            None,
            None,
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut out_blob,
        )
        .map_err(|e| format!("CryptUnprotectData failed: {e}"))?;

        let slice = std::slice::from_raw_parts(out_blob.pbData, out_blob.cbData as usize);
        let result = String::from_utf8(slice.to_vec())
            .map_err(|e| format!("UTF-8 decode failed: {e}"))?;
        let _ = LocalFree(HLOCAL(out_blob.pbData as *mut _));
        Ok(result)
    }
}

#[cfg(not(windows))]
pub fn protect_string(plain: &str) -> Result<String, String> {
    use base64::{engine::general_purpose::STANDARD, Engine};
    Ok(STANDARD.encode(plain.as_bytes()))
}

#[cfg(not(windows))]
pub fn unprotect_string(encoded: &str) -> Result<String, String> {
    use base64::{engine::general_purpose::STANDARD, Engine};
    let raw = STANDARD.decode(encoded).map_err(|e| e.to_string())?;
    String::from_utf8(raw).map_err(|e| e.to_string())
}
