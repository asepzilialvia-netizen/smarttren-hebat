const SUPABASE_URL = 'https://oifgihlajrqjhratlnra.supabase.co';
const SUPABASE_KEY = 'sb_publishable_eV7fseIt516e88Te2LXPLA_U6hu-ONh';
const STORAGE_BUCKET = 'dokumentasi-ibadah';

function doGet(e) {
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('Smarttren Hebat - Monitoring Ibadah Ramadhan')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1.0');
}

function supabaseFetch(endpoint, method = 'GET', payload = null, extraHeaders = {}) {
  const url = `${SUPABASE_URL}/rest/v1/${endpoint}`;
  const headers = Object.assign({
    'apikey': SUPABASE_KEY,
    'Authorization': `Bearer ${SUPABASE_KEY}`,
    'Content-Type': 'application/json',
    'Prefer': 'return=representation'
  }, extraHeaders);

  const options = {
    method: method,
    headers: headers,
    muteHttpExceptions: true
  };
  if (payload) options.payload = JSON.stringify(payload);

  const response = UrlFetchApp.fetch(url, options);
  const code = response.getResponseCode();
  const text = response.getContentText();
  if (code >= 200 && code < 300) {
    return text ? JSON.parse(text) : { success: true };
  }
  throw new Error(`Supabase Error (${code}): ${text}`);
}

function isValidUuid(val) {
  if (!val) return false;
  const s = String(val).trim();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
}

function normalizeUuid(val) {
  return isValidUuid(val) ? String(val).trim() : null;
}

function apiLogin(identifier, password) {
  try {
    const cleanId = String(identifier || '').trim();
    const cleanPw = String(password || '').trim();
    const query = `users?identifier=eq.${encodeURIComponent(cleanId)}&select=*,kelas(nama_kelas)`;
    const users = supabaseFetch(query, 'GET');
    if (!users || users.length === 0) {
      return { status: 'error', message: `Akun "${cleanId}" belum terdaftar.` };
    }
    const user = users[0];
    if (String(user.password) !== cleanPw) {
      return { status: 'error', message: 'Password salah!' };
    }
    user.kelas_id = normalizeUuid(user.kelas_id);
    delete user.password;
    return { status: 'success', data: user };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function apiUploadFoto(base64Data, fileName, mimeType) {
  try {
    const base64Clean = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
    const blob = Utilities.newBlob(Utilities.base64Decode(base64Clean), mimeType, fileName);
    const uniquePath = `kegiatan/${Date.now()}_${fileName.replace(/[^a-zA-Z0-9.]/g, '_')}`;
    const uploadUrl = `${SUPABASE_URL}/storage/v1/object/${STORAGE_BUCKET}/${uniquePath}`;
    const res = UrlFetchApp.fetch(uploadUrl, {
      method: 'POST',
      headers: {
        'apikey': SUPABASE_KEY,
        'Authorization': `Bearer ${SUPABASE_KEY}`,
        'Content-Type': mimeType
      },
      payload: blob.getBytes(),
      muteHttpExceptions: true
    });
    if (res.getResponseCode() >= 200 && res.getResponseCode() < 300) {
      return { status: 'success', url: `${SUPABASE_URL}/storage/v1/object/public/${STORAGE_BUCKET}/${uniquePath}` };
    }
    throw new Error('Gagal mengunggah foto: ' + res.getContentText());
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function apiSimpanLaporan(data) {
  try {
    let poin = 0;
    if (data.is_haid) {
      data.sholat_subuh = false; data.sholat_dzuhur = false; data.sholat_ashar = false; data.sholat_maghrib = false;
      data.sholat_isya = false; data.sholat_tarawih = false; data.sholat_dhuha = false; data.sholat_witir = false;
      data.status_puasa = 'UZUR_HAID';
      poin += 80;
    } else {
      ['sholat_subuh', 'sholat_dzuhur', 'sholat_ashar', 'sholat_maghrib', 'sholat_isya', 'sholat_tarawih', 'sholat_dhuha', 'sholat_witir']
        .forEach(k => { if (data[k]) poin += 10; });
      if (data.status_puasa === 'PUASA') poin += 20;
    }
    if (data.tilawah_surat) poin += 15;
    if (data.judul_ceramah) poin += 15;
    if (data.kegiatan_lain) poin += 10;
    if (data.foto_url) poin += 10;
    data.poin_didapat = poin;
    data.updated_at = new Date().toISOString();
    data.siswa_id = normalizeUuid(data.siswa_id);
    const result = supabaseFetch('laporan_ibadah?on_conflict=siswa_id,tanggal', 'POST', data, { 'Prefer': 'resolution=merge-duplicates,return=representation' });
    recalculateUserPoints(data.siswa_id);
    return { status: 'success', data: result[0] };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function recalculateUserPoints(siswaId) {
  const cleanId = normalizeUuid(siswaId);
  if (!cleanId) return;
  const laporan = supabaseFetch(`laporan_ibadah?siswa_id=eq.${encodeURIComponent(cleanId)}&select=poin_didapat`, 'GET');
  const totalPoin = laporan.reduce((sum, item) => sum + (item.poin_didapat || 0), 0);
  supabaseFetch(`users?id=eq.${encodeURIComponent(cleanId)}`, 'PATCH', { poin_total: totalPoin });
}

function apiGetDashboardData(role, userId, kelasId, tanggal) {
  try {
    const cleanUserId = normalizeUuid(userId);
    if (role === 'SISWA') {
      const laporan = supabaseFetch(`laporan_ibadah?siswa_id=eq.${encodeURIComponent(cleanUserId)}&order=tanggal.desc&limit=30`, 'GET');
      const user = supabaseFetch(`users?id=eq.${encodeURIComponent(cleanUserId)}&select=poin_total`, 'GET');
      return { status: 'success', laporan: laporan, poin_total: user[0]?.poin_total || 0 };
    }
    if (role === 'WALI_KELAS') {
      let effectiveKelasId = normalizeUuid(kelasId);
      if (cleanUserId) {
        const waliRows = supabaseFetch(`users?id=eq.${encodeURIComponent(cleanUserId)}&select=kelas_id`, 'GET');
        if (waliRows && waliRows[0] && normalizeUuid(waliRows[0].kelas_id)) {
          effectiveKelasId = normalizeUuid(waliRows[0].kelas_id);
        }
      }
      const siswaList = supabaseFetch(`users?role=ilike.SISWA&select=id,identifier,nama_lengkap,role,jenis_kelamin,kelas_id,poin_total&order=nama_lengkap.asc`, 'GET');
      const filteredSiswa = effectiveKelasId ? siswaList.filter(s => normalizeUuid(s.kelas_id) === effectiveKelasId) : siswaList;
      const finalSiswa = filteredSiswa.length ? filteredSiswa : siswaList;
      const ids = finalSiswa.map(s => normalizeUuid(s.id)).filter(Boolean);
      const inFilter = `in.(${ids.join(',')})`;
      const laporanList = ids.length ? supabaseFetch(`laporan_ibadah?tanggal=eq.${encodeURIComponent(tanggal)}&siswa_id=${encodeURIComponent(inFilter)}&select=*`, 'GET') : [];
      const semuaLaporan = ids.length ? supabaseFetch(`laporan_ibadah?siswa_id=${encodeURIComponent(inFilter)}&order=tanggal.desc&limit=200`, 'GET') : [];
      return { status: 'success', kelas_id: effectiveKelasId, siswa: finalSiswa, laporanHariIni: laporanList, riwayat: semuaLaporan };
    }
    const allUsers = supabaseFetch(`users?select=id,identifier,nama_lengkap,role,jenis_kelamin,kelas_id,poin_total,kelas(nama_kelas)`, 'GET');
    const allKelas = supabaseFetch(`kelas?select=*`, 'GET');
    const allLaporan = supabaseFetch(`laporan_ibadah?order=tanggal.desc&limit=300`, 'GET');
    return { status: 'success', users: allUsers, kelas: allKelas, laporan: allLaporan };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function apiSimpanKomentar(laporanId, waliKelasId, komentar) {
  try {
    const res = supabaseFetch(`laporan_ibadah?id=eq.${encodeURIComponent(normalizeUuid(laporanId))}`, 'PATCH', {
      komentar_wali: komentar,
      wali_kelas_id: normalizeUuid(waliKelasId),
      komentar_at: new Date().toISOString()
    });
    return { status: 'success', data: res[0] };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function apiHapusLaporan(laporanId, siswaId) {
  try {
    supabaseFetch(`laporan_ibadah?id=eq.${encodeURIComponent(normalizeUuid(laporanId))}`, 'DELETE');
    recalculateUserPoints(siswaId);
    return { status: 'success' };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function apiAdminSaveUser(userData) {
  try {
    userData.kelas_id = normalizeUuid(userData.kelas_id);
    const recId = normalizeUuid(userData.id);
    if (recId) {
      delete userData.id;
      if (!userData.password) delete userData.password;
      const res = supabaseFetch(`users?id=eq.${encodeURIComponent(recId)}`, 'PATCH', userData);
      return { status: 'success', data: res[0] };
    }
    delete userData.id;
    const res = supabaseFetch('users', 'POST', userData);
    return { status: 'success', data: res[0] };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function apiAdminBulkSaveUsers(usersArray) {
  try {
    const cleaned = (usersArray || []).map(u => Object.assign({}, u, { kelas_id: normalizeUuid(u.kelas_id) }));
    const res = supabaseFetch('users?on_conflict=identifier', 'POST', cleaned, { 'Prefer': 'resolution=merge-duplicates,return=representation' });
    return { status: 'success', count: res.length, data: res };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function apiAdminDeleteUser(userId) {
  try {
    supabaseFetch(`users?id=eq.${encodeURIComponent(normalizeUuid(userId))}`, 'DELETE');
    return { status: 'success' };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function apiAdminSaveKelas(namaKelas, tingkat) {
  try {
    const res = supabaseFetch('kelas', 'POST', { nama_kelas: namaKelas, tingkat: tingkat });
    return { status: 'success', data: res[0] };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}

function apiAdminDeleteKelas(kelasId) {
  try {
    supabaseFetch(`kelas?id=eq.${encodeURIComponent(normalizeUuid(kelasId))}`, 'DELETE');
    return { status: 'success' };
  } catch (err) {
    return { status: 'error', message: err.message };
  }
}
