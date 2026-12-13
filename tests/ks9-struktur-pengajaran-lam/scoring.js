/* ==========================================================================
   PATS PORTAL - SCORING ENGINE KS9: APACA Learning Approach / Method (LAM)
   Versi 2.0-Premium | Mesin Kalkulasi, Diagnostik Lintas Dimensi & Sintesis
   ========================================================================== */

const REKAP_GAS_ENDPOINT = "https://script.google.com/macros/s/AKfycbxMq4NjUbe0YCiYRrMXG4TvztEi8B7xpc04Te3JNNV7BBnQSCMFD1CgB0lRBUFDINWY/exec";

const KS9_Scoring = {
  /**
   * Helper normalisasi string agar perbedaan huruf kapital/spasi antara
   * soal.json dan rubrik.json tidak menyebabkan skor jatuh menjadi 0%.
   */
  _normalizeKey(str) {
    return String(str || "")
      .toLowerCase()
      .replace(/[-_]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  },

  /**
   * Helper menentukan norma kategori & estimasi T-Score langsung dari rubrik.json
   */
  _resolveNorma(persentase, normaList) {
    const fallbackNorma = [
      { min_skor: 81, max_skor: 100, kategori: "Sangat Dominan", t_score: "T ≥ 63", warna: "#059669", interpretasi: "" },
      { min_skor: 61, max_skor: 80, kategori: "Dominan", t_score: "55 ≤ T < 63", warna: "#0284c7", interpretasi: "" },
      { min_skor: 41, max_skor: 60, kategori: "Moderat / Adaptif", t_score: "45 ≤ T < 55", warna: "#d97706", interpretasi: "" },
      { min_skor: 21, max_skor: 40, kategori: "Rendah", t_score: "37 ≤ T < 45", warna: "#f97316", interpretasi: "" },
      { min_skor: 0, max_skor: 20, kategori: "Sangat Rendah", t_score: "T < 37", warna: "#ef4444", interpretasi: "" }
    ];
    const list = Array.isArray(normaList) && normaList.length > 0 ? normaList : fallbackNorma;
    const found = list.find(n => persentase >= n.min_skor && persentase <= n.max_skor);
    return found || list[list.length - 1];
  },

  /**
   * Helper memformat tanggal & jam asesmen berbahasa Indonesia
   */
  _formatTanggalIndo(dateObj = new Date()) {
    const bulan = [
      "Januari", "Februari", "Maret", "April", "Mei", "Juni",
      "Juli", "Agustus", "September", "Oktober", "November", "Desember"
    ];
    const tgl = dateObj.getDate();
    const bln = bulan[dateObj.getMonth()];
    const thn = dateObj.getFullYear();
    const jam = String(dateObj.getHours()).padStart(2, "0");
    const mnt = String(dateObj.getMinutes()).padStart(2, "0");
    return `${tgl} ${bln} ${thn}, ${jam}:${mnt} WIB`;
  },

  /**
   * Evaluasi utama KS9 LAM.
   * Parameter ke-4 (userSession) bersifat opsional untuk personalisasi nama
   * pada narasi Ringkasan Eksekutif tanpa memutus kompatibilitas 3 argumen lama.
   */
  evaluate(answers = {}, soalData = {}, rubrikData = {}, userSession = null) {
    const rawScores = {};
    const itemCounts = {};

    // ----------------------------------------------------------------------
    // 1. Invariance Response Check (Deteksi Asal Klik / Careless Responding)
    // ----------------------------------------------------------------------
    const answeredKeys = Object.keys(answers);
    const totalAnswered = answeredKeys.length;
    const uniqueAnswers = new Set(Object.values(answers).map(v => Number(v)));

    if (totalAnswered >= 100 && uniqueAnswers.size === 1) {
      return {
        isInvalid: true,
        message: "Flag: Invalid - Careless Responding (Jawaban terdeteksi seragam pada seluruh 100 item)."
      };
    }

    // ----------------------------------------------------------------------
    // 2. Kalkulasi Skor Mentah (RS) & Jumlah Item per Sub-Dimensi
    // ----------------------------------------------------------------------
    if (soalData && Array.isArray(soalData.questions)) {
      soalData.questions.forEach(q => {
        const key = q.sub_dimensi;
        if (!key) return;
        if (!rawScores[key]) {
          rawScores[key] = 0;
          itemCounts[key] = 0;
        }
        const val = Number(answers[q.id]) || 1; // Skala Likert 1-4 (Favorable)
        rawScores[key] += val;
        itemCounts[key] += 1;
      });
    }

    // Bangun indeks pencarian ter-normalisasi untuk pencegahan mismatch key
    const normalizedScoreMap = {};
    for (const [subDim, rs] of Object.entries(rawScores)) {
      const n = itemCounts[subDim] || 4;
      const minRS = n * 1;
      const rangeRS = n * 3; // (4 - 1) * n -> untuk 4 item = 12
      const pSub = Math.round(((rs - minRS) / rangeRS) * 100);
      const safePsub = Math.max(0, Math.min(100, pSub));
      const norma = this._resolveNorma(safePsub, rubrikData.norma_kategori);

      const scoreObj = {
        rs: rs,
        jumlah_item: n,
        persentase: safePsub,
        kategori: norma.kategori,
        t_score: norma.t_score,
        color: norma.warna || "#0284c7",
        norma_interpretasi: norma.interpretasi || ""
      };

      normalizedScoreMap[this._normalizeKey(subDim)] = scoreObj;
    }

    // ----------------------------------------------------------------------
    // 3. Pengelompokan 4 Dimensi Utama & Pemetaan Lengkap 25 Sub-Dimensi
    // ----------------------------------------------------------------------
    const subDimensiResults = {}; // Key baku sesuai rubrik.json
    const reportData = {};
    const topTraits = {};
    const secondaryTraits = {};
    const tiedTopTraits = {};
    const allSubListFlat = [];

    const rubrikDimensi = rubrikData.rubrik_dimensi || {};

    for (const [dimKey, dimData] of Object.entries(rubrikDimensi)) {
      const dimLabel = dimData.label_tampilan || dimKey.replace(/_/g, " ");
      reportData[dimKey] = {
        key: dimKey,
        label_tampilan: dimLabel,
        deskripsi: dimData.deskripsi || "",
        sub_list: []
      };

      const subDimensiObj = dimData.sub_dimensi || {};
      for (const [subKey, subInfo] of Object.entries(subDimensiObj)) {
        const matched = normalizedScoreMap[this._normalizeKey(subKey)];
        const fallbackNorma = this._resolveNorma(0, rubrikData.norma_kategori);
        const res = matched || {
          rs: 4,
          jumlah_item: 4,
          persentase: 0,
          kategori: fallbackNorma.kategori,
          t_score: fallbackNorma.t_score,
          color: fallbackNorma.warna || "#ef4444",
          norma_interpretasi: fallbackNorma.interpretasi || ""
        };

        const enrichedSub = {
          nama: subKey,
          dimensi_key: dimKey,
          dimensi_label: dimLabel,
          ...res,
          ...subInfo
        };

        subDimensiResults[subKey] = enrichedSub;
        reportData[dimKey].sub_list.push(enrichedSub);
        allSubListFlat.push(enrichedSub);
      }

      // Urutkan sub-dimensi dari persentase tertinggi ke terendah
      reportData[dimKey].sub_list.sort((a, b) => b.persentase - a.persentase);

      const sortedList = reportData[dimKey].sub_list;
      const top1 = sortedList[0] || null;
      const top2 = sortedList[1] || null;

      topTraits[dimKey] = top1;
      secondaryTraits[dimKey] = top2;

      // Deteksi skor seri (tie) pada peringkat tertinggi di tiap dimensi
      if (top1) {
        tiedTopTraits[dimKey] = sortedList.filter(s => s.persentase === top1.persentase);
      } else {
        tiedTopTraits[dimKey] = [];
      }
    }

    // ----------------------------------------------------------------------
    // 4. Data Chart Aktivitas Utama (Sudah Terurut Tertinggi -> Terendah)
    // ----------------------------------------------------------------------
    const aktivitasChartData = { labels: [], data: [], colors: [], categories: [] };
    if (reportData.Aktivitas_Utama && Array.isArray(reportData.Aktivitas_Utama.sub_list)) {
      reportData.Aktivitas_Utama.sub_list.forEach(item => {
        aktivitasChartData.labels.push(item.nama);
        aktivitasChartData.data.push(item.persentase);
        aktivitasChartData.colors.push(item.color);
        aktivitasChartData.categories.push(item.kategori);
      });
    }

    // ----------------------------------------------------------------------
    // 5. Bab I: Analisa Pola & Kualitas Respon (Response Pattern Check)
    // ----------------------------------------------------------------------
    const allPct = allSubListFlat.map(s => s.persentase);
    const countSub = allPct.length || 1;
    const meanPct = Math.round(allPct.reduce((acc, v) => acc + v, 0) / countSub);
    const variance = allPct.reduce((acc, v) => acc + Math.pow(v - meanPct, 2), 0) / countSub;
    const sdPct = Math.round(Math.sqrt(variance) * 10) / 10;
    const maxPct = allPct.length ? Math.max(...allPct) : 0;
    const minPct = allPct.length ? Math.min(...allPct) : 0;
    const rangePct = maxPct - minPct;

    let patternKey = "normal";
    if (meanPct >= 85) {
      patternKey = "tinggi_ekstrem";
    } else if (meanPct <= 30) {
      patternKey = "rendah_ekstrem";
    } else if (rangePct >= 60 || sdPct >= 22) {
      patternKey = "tajam";
    } else if (sdPct <= 12 && rangePct <= 35) {
      patternKey = "adaptif";
    }

    const patternNote = (rubrikData.response_pattern_notes && rubrikData.response_pattern_notes[patternKey]) || {
      label: "Pola Respon Valid",
      warna: "#0f766e",
      deskripsi: "Sebaran respon valid dan dapat diinterpretasikan."
    };

    const responsePattern = {
      key: patternKey,
      ...patternNote,
      stats: {
        total_item_dijawab: totalAnswered,
        rata_rata_persentase: meanPct,
        standar_deviasi: sdPct,
        skor_tertinggi: maxPct,
        skor_terendah: minPct,
        rentang_kontras: rangePct
      }
    };

    // ----------------------------------------------------------------------
    // 6. Bab II: Indeks Fleksibilitas Belajar (Learning Agility Score)
    // ----------------------------------------------------------------------
    const adaptifOrHigherCount = allSubListFlat.filter(s => s.persentase >= 41).length;
    const adaptifRatio = Math.round((adaptifOrHigherCount / countSub) * 100);
    const lowFrictionCount = allSubListFlat.filter(s => s.persentase <= 20).length;

    let flexLevel = "Moderat";
    if (adaptifRatio >= 75 && sdPct <= 20 && lowFrictionCount <= 2) {
      flexLevel = "Tinggi";
    } else if (adaptifRatio < 50 || sdPct >= 23 || lowFrictionCount >= 5) {
      flexLevel = "Spesifik";
    }

    const flexInfo = (rubrikData.indeks_fleksibilitas && rubrikData.indeks_fleksibilitas[flexLevel]) || {
      label: `Fleksibilitas Belajar ${flexLevel}`,
      warna: "#0284c7",
      deskripsi: ""
    };

    const flexibility = {
      level: flexLevel,
      skor_indeks: adaptifRatio,
      jumlah_metode_nyaman: adaptifOrHigherCount,
      total_metode: countSub,
      ...flexInfo
    };

    // ----------------------------------------------------------------------
    // 7. Bab II: Penentuan Arketipe Pemelajar & Narasi Sintesis Psikolog
    // ----------------------------------------------------------------------
    const topSumber = topTraits.Sumber_Pembelajaran;
    const topAktivitas = topTraits.Aktivitas_Utama;
    const topStruktur = topTraits.Struktur_Pembelajaran;
    const topOrientasi = topTraits.Orientasi_Pembelajaran;

    const arketipe = this._resolveArketipe(topSumber, topOrientasi, rubrikData.arketipe_pembelajar);

    const namaPeserta = (userSession && userSession.nama_lengkap && userSession.nama_lengkap.trim() !== "")
      ? userSession.nama_lengkap.trim()
      : "Peserta";

    const executiveSummary = this._generateExecutiveSummary({
      namaPeserta,
      arketipe,
      topSumber,
      topAktivitas,
      topStruktur,
      topOrientasi,
      secondaryAktivitas: secondaryTraits.Aktivitas_Utama,
      flexibility
    });

    // ----------------------------------------------------------------------
    // 8. Bab IV: Dinamika Lintas Dimensi (Sinergi, Gesekan & Peta Motivasi)
    // ----------------------------------------------------------------------
    const dinamika = this._analyzeCrossDimensions(
      subDimensiResults,
      topTraits,
      rubrikData.dinamika_lintas_dimensi
    );

    // ----------------------------------------------------------------------
    // 9. Bab V: Profil Dominan Mendalam (Dengan Fallback Profil Adaptif)
    // ----------------------------------------------------------------------
    const dominantProfiles = this._extractDominantProfiles(reportData);

    // ----------------------------------------------------------------------
    // 10. Bab VI: Zona Hambatan (Skor Rendah <= 40%) & Jembatan Adaptasi
    // ----------------------------------------------------------------------
    const frictionZones = this._extractFrictionZones(allSubListFlat);

    // ----------------------------------------------------------------------
    // 11. Bab VII: Cetak Biru Aksi Nyata (Ekosistem, Bimbel, Skrip, Roadmap)
    // ----------------------------------------------------------------------
    const actionPlaybook = this._buildActionPlaybook({
      topSumber,
      topAktivitas,
      topStruktur,
      topOrientasi,
      frictionZones,
      rubrikData
    });

    // ----------------------------------------------------------------------
    // 12. Bab VIII: Evaluasi Protokol Aplikasi Khusus & Pertanyaan Refleksi
    // ----------------------------------------------------------------------
    const protokolAplikasi = this._evaluateProtokolAplikasi(
      subDimensiResults,
      rubrikData.protokol_aplikasi
    );

    const pertanyaanRefleksi = this._buildPertanyaanRefleksi(
      topOrientasi,
      rubrikData.pertanyaan_refleksi
    );

    // ----------------------------------------------------------------------
    // Return Kontrak Hasil Lengkap (100% Sinkron ke result.html)
    // ----------------------------------------------------------------------
    return {
      isInvalid: false,
      meta: {
        kode_tes: rubrikData.kode_tes || "KS9",
        nama_tes: rubrikData.nama_tes || "APACA Learning Approach / Method Test (LAM)",
        versi_rubrik: rubrikData.versi_rubrik || "2.0-Premium",
        tanggal_asesmen: this._formatTanggalIndo(new Date()),
        informasi_umum: rubrikData.informasi_umum || "",
        batasan_penggunaan: rubrikData.batasan_penggunaan || "",
        psikolog: rubrikData.psikolog_penanggung_jawab || { nama: "Tim Asesmen APACA", sipp: "-" }
      },
      // Struktur lama (tetap terjaga penuh)
      subDimensiResults: subDimensiResults,
      reportData: reportData,
      aktivitasChartData: aktivitasChartData,
      topTraits: topTraits,
      // Struktur tambahan Premium v2.0
      secondaryTraits: secondaryTraits,
      tiedTopTraits: tiedTopTraits,
      responsePattern: responsePattern,
      flexibility: flexibility,
      arketipe: arketipe,
      executiveSummary: executiveSummary,
      dinamika: dinamika,
      dominantProfiles: dominantProfiles,
      frictionZones: frictionZones,
      actionPlaybook: actionPlaybook,
      protokolAplikasi: protokolAplikasi,
      normaKategori: rubrikData.norma_kategori || [],
      pertanyaanRefleksi: pertanyaanRefleksi
    };
  },

  /**
   * Menentukan Arketipe Pemelajar berdasarkan kombinasi Sumber + Orientasi
   */
  _resolveArketipe(topSumber, topOrientasi, arketipeData = {}) {
    const sumberNama = topSumber ? topSumber.nama : "Guided learning";
    const orientasiNama = topOrientasi ? topOrientasi.nama : "";

    const kombinasiList = Array.isArray(arketipeData.kombinasi) ? arketipeData.kombinasi : [];
    const matched = kombinasiList.find(k =>
      k.syarat_sumber === sumberNama &&
      Array.isArray(k.syarat_orientasi) &&
      k.syarat_orientasi.includes(orientasiNama)
    );

    if (matched) return matched;

    const fallbackMap = arketipeData.fallback_by_sumber || {};
    if (fallbackMap[sumberNama]) return fallbackMap[sumberNama];

    return {
      id: "ark_adaptif_default",
      gelar: "The Adaptive Learner",
      tagline: "Pemelajar luwes yang mampu menyesuaikan strategi belajar lintas konteks.",
      deskripsi_singkat: "Menunjukkan keseimbangan pendekatan belajar yang memungkinkannya beradaptasi pada beragam metode pengajaran."
    };
  },

  /**
   * Generator Narasi Sintesis Psikolog (3 Paragraf Utuh & Personal)
   */
  _generateExecutiveSummary({
    namaPeserta,
    arketipe,
    topSumber,
    topAktivitas,
    topStruktur,
    topOrientasi,
    secondaryAktivitas,
    flexibility
  }) {
    const sNama = topSumber ? `${topSumber.nama} (${topSumber.persentase}%)` : "-";
    const sLabel = topSumber?.label_id || topSumber?.nama || "-";
    const aNama = topAktivitas ? `${topAktivitas.nama} (${topAktivitas.persentase}%)` : "-";
    const aLabel = topAktivitas?.label_id || topAktivitas?.nama || "-";
    const a2Nama = secondaryAktivitas ? `${secondaryAktivitas.nama} (${secondaryAktivitas.persentase}%)` : null;
    const stNama = topStruktur ? `${topStruktur.nama} (${topStruktur.persentase}%)` : "-";
    const stLabel = topStruktur?.label_id || topStruktur?.nama || "-";
    const oNama = topOrientasi ? `${topOrientasi.nama} (${topOrientasi.persentase}%)` : "-";
    const oLabel = topOrientasi?.label_id || topOrientasi?.nama || "-";

    const p1 = `Berdasarkan pemetaan menyeluruh terhadap 100 indikator pendekatan belajar, ${namaPeserta} memunculkan profil utama sebagai "${arketipe.gelar}" — ${arketipe.tagline.charAt(0).toLowerCase() + arketipe.tagline.slice(1)} Dalam ekosistem belajar sehari-hari, kendali belajar paling alaminya bertumpu pada pola ${sNama} (${sLabel}), dengan dorongan motivasi terdalam yang digerakkan oleh ${oNama} (${oLabel}).`;

    const p2AktivitasTambahan = a2Nama && secondaryAktivitas.persentase >= 61
      ? `, yang turut diperkuat oleh preferensi sekunder pada ${a2Nama}`
      : "";

    const p2 = `Secara kognitif, informasi diserap dan diendapkan paling tajam ketika ${namaPeserta} dilibatkan dalam aktivitas berbasis ${aNama} (${aLabel})${p2AktivitasTambahan}. Agar kapasitas tersebut tidak terhambat oleh rasa cemas ataupun kebosanan, pendekatan ini perlu dibingkai dalam ekosistem struktur ${stNama} (${stLabel}) yang selaras dengan ritme alaminya.`;

    const p3 = `Dari sisi kelenturan adaptasi, ${namaPeserta} mencatatkan kategori "${flexibility.label}" (nyaman/adaptif pada ${flexibility.jumlah_metode_nyaman} dari ${flexibility.total_metode} sub-pendekatan belajar). ${flexibility.deskripsi} Kunci mengoptimalkan prestasi ${namaPeserta} bukan dengan memaksakan jam belajar lebih panjang, melainkan menyelaraskan metode di rumah dan di sekolah mengikuti cetak biru profil di bawah ini.`;

    return [p1, p2, p3];
  },

  /**
   * Analisa Dinamika Lintas Dimensi: Sinergi Kekuatan, Potensi Gesekan & Peta Motivasi
   */
  _analyzeCrossDimensions(subMap, topTraits, dinamikaData = {}) {
    const sinergiMatched = [];
    const sinergiList = Array.isArray(dinamikaData.sinergi_kekuatan) ? dinamikaData.sinergi_kekuatan : [];

    sinergiList.forEach(item => {
      const terpenuhi = Array.isArray(item.syarat) && item.syarat.every(sy => {
        const sub = subMap[sy.sub_dimensi];
        return sub && sub.persentase >= sy.min_skor;
      });
      if (terpenuhi) {
        const bukti = item.syarat.map(sy => `${sy.sub_dimensi} (${subMap[sy.sub_dimensi].persentase}%)`).join(" + ");
        sinergiMatched.push({
          ...item,
          kombinasi_skor: bukti
        });
      }
    });

    // Fallback sinergi dinamis jika tidak ada kombinasi aturan tetap yang mencapai >= 61%
    if (sinergiMatched.length === 0 && topTraits.Sumber_Pembelajaran && topTraits.Aktivitas_Utama) {
      const s = topTraits.Sumber_Pembelajaran;
      const a = topTraits.Aktivitas_Utama;
      const o = topTraits.Orientasi_Pembelajaran;
      sinergiMatched.push({
        id: "sin_dinamis_utama",
        judul: `Sinergi Utama: ${s.nama} + ${a.nama}`,
        kombinasi_skor: `${s.nama} (${s.persentase}%) + ${a.nama} (${a.persentase}%)`,
        penjelasan: `Kombinasi kecenderungan tertinggi peserta menunjukkan bahwa cara paling efektif menyalakan potensinya adalah memadukan pendampingan bergaya ${s.label_id || s.nama} dengan aktivitas ${a.label_id || a.nama}, lalu mengarahkannya pada tujuan ${o ? (o.label_id || o.nama) : "pengembangan diri yang bermakna"}.`
      });
    }

    // Evaluasi Potensi Gesekan / Konflik Internal
    const gesekanMatched = [];
    const gesekanList = Array.isArray(dinamikaData.potensi_gesekan) ? dinamikaData.potensi_gesekan : [];

    gesekanList.forEach(item => {
      const terpenuhi = Array.isArray(item.syarat) && item.syarat.every(sy => {
        const sub = subMap[sy.sub_dimensi];
        if (!sub) return false;
        const val = sub.persentase;
        if (sy.operator === ">=") return val >= sy.nilai;
        if (sy.operator === "<=") return val <= sy.nilai;
        if (sy.operator === ">") return val > sy.nilai;
        if (sy.operator === "<") return val < sy.nilai;
        return false;
      });

      if (terpenuhi) {
        const bukti = item.syarat.map(sy => `${sy.sub_dimensi} (${subMap[sy.sub_dimensi].persentase}%)`).join(" vs ");
        gesekanMatched.push({
          ...item,
          kombinasi_skor: bukti
        });
      }
    });

    // Agregasi Pemicu Motivasi vs Pematah Semangat dari 4 Pilar Dominan
    const triggers = [];
    const killers = [];
    Object.values(topTraits).forEach(trait => {
      if (!trait) return;
      if (trait.pemicu_motivasi) {
        triggers.push({
          sumber_pilar: trait.dimensi_label,
          sub_dimensi: trait.nama,
          teks: trait.pemicu_motivasi
        });
      }
      if (trait.pematah_semangat) {
        killers.push({
          sumber_pilar: trait.dimensi_label,
          sub_dimensi: trait.nama,
          teks: trait.pematah_semangat
        });
      }
    });

    return {
      sinergi: sinergiMatched.slice(0, 4), // Maksimal 4 paling relevan agar padat & tajam
      gesekan: gesekanMatched,
      status_harmoni: gesekanMatched.length === 0
        ? "Profil antar dimensi peserta tergolong harmonis tanpa konflik tarikan ekstrem. Tantangan utamanya lebih berfokus pada konsistensi implementasi metode dominan di keseharian."
        : `Terdeteksi ${gesekanMatched.length} dinamika tarik-menarik lintas dimensi yang sangat penting dipahami orang tua dan pendidik agar tidak salah membaca perilaku belajar peserta.`,
      pemicu_motivasi: triggers,
      pematah_semangat: killers
    };
  },

  /**
   * Ekstraksi Profil Dominan (>= 61%) dengan Mekanisme Fallback Adaptif
   * agar Bab V tidak pernah kosong meskipun seluruh skor berada di rentang moderat.
   */
  _extractDominantProfiles(reportData) {
    const groups = [];
    let totalDominantCount = 0;
    let usedFallbackAny = false;

    for (const [dimKey, dimData] of Object.entries(reportData)) {
      const dominants = dimData.sub_list.filter(s => s.persentase >= 61);
      totalDominantCount += dominants.length;

      if (dominants.length > 0) {
        groups.push({
          dimensi_key: dimKey,
          dimensi_label: dimData.label_tampilan,
          deskripsi: dimData.deskripsi,
          is_fallback: false,
          items: dominants.map(d => ({ ...d, is_fallback_item: false }))
        });
      } else if (dimData.sub_list.length > 0) {
        // Fallback: ambil Top 1 (dan Top 2 jika nilainya seri) sebagai Kecenderungan Relatif Tertinggi
        usedFallbackAny = true;
        const topScore = dimData.sub_list[0].persentase;
        const relativeTops = dimData.sub_list.filter(s => s.persentase === topScore).slice(0, 2);

        groups.push({
          dimensi_key: dimKey,
          dimensi_label: dimData.label_tampilan,
          deskripsi: dimData.deskripsi,
          is_fallback: true,
          items: relativeTops.map(d => ({ ...d, is_fallback_item: true }))
        });
      }
    }

    return {
      isGlobalAdaptiveFallback: totalDominantCount === 0,
      hasAnyFallback: usedFallbackAny,
      groups: groups
    };
  },

  /**
   * Ekstraksi Zona Hambatan (Skor <= 40%) beserta Jembatan Adaptasinya
   */
  _extractFrictionZones(allSubListFlat) {
    const sortedAsc = [...allSubListFlat].sort((a, b) => a.persentase - b.persentase);
    const lowItems = sortedAsc.filter(s => s.persentase <= 40);

    if (lowItems.length > 0) {
      // Pilih hingga 4 zona hambatan paling kritis (prioritaskan variasi dimensi bila banyak)
      const selected = [];
      const seenDim = new Set();

      // Pass 1: Ambil skor terendah dari tiap dimensi yang berbeda dulu
      for (const item of lowItems) {
        if (!seenDim.has(item.dimensi_key) && selected.length < 4) {
          selected.push({ ...item, is_relative_low: false });
          seenDim.add(item.dimensi_key);
        }
      }
      // Pass 2: Lengkapi hingga 4 jika masih ada slot
      for (const item of lowItems) {
        if (selected.length >= 4) break;
        if (!selected.some(s => s.nama === item.nama)) {
          selected.push({ ...item, is_relative_low: false });
        }
      }

      selected.sort((a, b) => a.persentase - b.persentase);

      return {
        hasCriticalFriction: true,
        totalLowCount: lowItems.length,
        catatan_pengantar: `Ditemukan ${lowItems.length} pendekatan belajar pada zona Rendah/Sangat Rendah (≤ 40%). Berikut adalah pendekatan dengan risiko gesekan tertinggi beserta strategi jembatan adaptasi agar peserta tetap tangguh saat harus menghadapinya di kelas.`,
        items: selected
      };
    }

    // Jika tidak ada satupun skor <= 40% (profil sangat adaptif/tinggi)
    const relativeLows = sortedAsc.slice(0, 2).map(item => ({ ...item, is_relative_low: true }));
    return {
      hasCriticalFriction: false,
      totalLowCount: 0,
      catatan_pengantar: "Kabar baik: tidak ditemukan zona hambatan ekstrem (≤ 40%) pada profil peserta. Meski demikian, dua pendekatan dengan skor relatif terendah di bawah ini tetap bermanfaat disiasati agar energi belajar tetap efisien.",
      items: relativeLows
    };
  },

  /**
   * Menyusun Bab VII: Cetak Biru Aksi Nyata (Ekosistem, Bimbel, Skrip, Roadmap 30 Hari)
   */
  _buildActionPlaybook({ topSumber, topAktivitas, topStruktur, topOrientasi, frictionZones, rubrikData }) {
    const sumberKey = topSumber?.nama || "Guided learning";
    const strukturKey = topStruktur?.nama || "Guided learning";
    const orientasiKey = topOrientasi?.nama || "Knowledge-oriented";
    const aktivitasKey = topAktivitas?.nama || "Discussion-based";

    const ekosistemMap = rubrikData.ekosistem_belajar_by_struktur || {};
    const ekosistem = {
      dasar_struktur: strukturKey,
      ...(ekosistemMap[strukturKey] || {
        suasana_ruang: "Ruang belajar tenang, rapi, dan memiliki pencahayaan baik.",
        pola_jadwal: "Jadwal belajar konsisten dengan jeda istirahat teratur.",
        peran_pendamping: "Mendampingi secara suportif dan melakukan evaluasi berkala."
      })
    };

    const bimbelMap = rubrikData.rekomendasi_bimbel_by_sumber || {};
    const rekomendasiBimbel = {
      dasar_sumber: sumberKey,
      ...(bimbelMap[sumberKey] || {
        format_utama: "Pendampingan belajar yang sesuai tingkat kemandirian peserta.",
        format_alternatif: "Kelompok belajar kecil yang suportif.",
        hindari_format: "Format belajar yang memicu kejenuhan berkepanjangan.",
        alasan_investasi: "Penyelarasan format bimbel mencegah pemborosan biaya dan kelelahan belajar."
      })
    };

    // Gabungkan Skrip Komunikasi (2 dari Sumber + 2 dari Orientasi)
    const skripSumber = (rubrikData.skrip_komunikasi?.by_sumber?.[sumberKey] || []).map(s => ({
      kategori: `Kendali Belajar (${sumberKey})`,
      ...s
    }));
    const skripOrientasi = (rubrikData.skrip_komunikasi?.by_orientasi?.[orientasiKey] || []).map(s => ({
      kategori: `Motivasi (${orientasiKey})`,
      ...s
    }));
    const skripKomunikasi = [...skripSumber, ...skripOrientasi];

    // Interpolasi Roadmap 30 Hari
    const mediaUtama = (topAktivitas && Array.isArray(topAktivitas.alat_dan_media_rekomendasi) && topAktivitas.alat_dan_media_rekomendasi[0])
      ? topAktivitas.alat_dan_media_rekomendasi[0]
      : "media catatan visual terstruktur";
    const hambatanUtama = (frictionZones && frictionZones.items && frictionZones.items[0])
      ? frictionZones.items[0].nama
      : "metode yang kurang disukai";

    const replaceTokens = (text) => String(text || "")
      .replace(/\{struktur\}/g, strukturKey)
      .replace(/\{sumber\}/g, sumberKey)
      .replace(/\{aktivitas\}/g, aktivitasKey)
      .replace(/\{media\}/g, mediaUtama)
      .replace(/\{orientasi\}/g, orientasiKey)
      .replace(/\{hambatan\}/g, hambatanUtama);

    const roadmap30Hari = (Array.isArray(rubrikData.roadmap_30_hari) ? rubrikData.roadmap_30_hari : []).map(step => ({
      minggu: step.minggu,
      judul: step.judul,
      fokus: replaceTokens(step.fokus),
      langkah_aksi: (step.langkah_aksi || []).map(replaceTokens)
    }));

    return {
      ekosistem,
      rekomendasiBimbel,
      skripKomunikasi,
      roadmap30Hari
    };
  },

  /**
   * Evaluasi Otomatis 5 Program pada Protokol Aplikasi Khusus
   */
  _evaluateProtokolAplikasi(subMap, protokolList = []) {
    if (!Array.isArray(protokolList)) return [];

    return protokolList.map(prog => {
      const syaratEvaluated = (prog.syarat || []).map(sy => {
        const sub = subMap[sy.sub_dimensi];
        const skorAktual = sub ? sub.persentase : 0;
        return {
          sub_dimensi: sy.sub_dimensi,
          min_skor: sy.min_skor,
          skor_aktual: skorAktual,
          memenuhi: skorAktual >= sy.min_skor,
          mendekati: skorAktual >= (sy.min_skor - 10) && skorAktual < sy.min_skor
        };
      });

      const isAllLogic = prog.tipe_logika === "ALL";
      const isMemenuhi = isAllLogic
        ? syaratEvaluated.every(s => s.memenuhi)
        : syaratEvaluated.some(s => s.memenuhi);

      const isPertimbangan = !isMemenuhi && (isAllLogic
        ? syaratEvaluated.every(s => s.memenuhi || s.mendekati)
        : syaratEvaluated.some(s => s.mendekati));

      let status = "Belum Direkomendasikan";
      let badgeColor = "#64748b";
      let bgTint = "#f8fafc";
      let rekomendasiTeks = prog.rekomendasi_belum || "";

      if (isMemenuhi) {
        status = "Direkomendasikan";
        badgeColor = "#059669";
        bgTint = "#ecfdf5";
        rekomendasiTeks = prog.rekomendasi_memenuhi || "";
      } else if (isPertimbangan) {
        status = "Pertimbangan Bertahap";
        badgeColor = "#d97706";
        bgTint = "#fffbeb";
        rekomendasiTeks = prog.rekomendasi_pertimbangan || "";
      }

      const ringkasanBukti = syaratEvaluated
        .map(s => `${s.sub_dimensi}: ${s.skor_aktual}% (target ≥ ${s.min_skor}%)`)
        .join(" | ");

      return {
        id: prog.id,
        nama_program: prog.nama_program,
        deskripsi_cut_off: prog.deskripsi_cut_off,
        status: status,
        badge_color: badgeColor,
        bg_tint: bgTint,
        ringkasan_bukti: ringkasanBukti,
        detail_syarat: syaratEvaluated,
        rekomendasi: rekomendasiTeks
      };
    });
  },

  /**
   * Menyusun 4 Pertanyaan Refleksi Terpersonalisasi (2 Umum + 2 Orientasi Utama)
   */
  _buildPertanyaanRefleksi(topOrientasi, refleksiData = {}) {
    const umum = Array.isArray(refleksiData.umum) ? refleksiData.umum : [];
    const orientasiKey = topOrientasi?.nama || "";
    const spesifik = (refleksiData.by_orientasi && Array.isArray(refleksiData.by_orientasi[orientasiKey]))
      ? refleksiData.by_orientasi[orientasiKey]
      : [];

    return [
      ...umum.map(q => ({ kategori: "Refleksi Umum", pertanyaan: q })),
      ...spesifik.map(q => ({ kategori: `Pendalaman Motivasi (${orientasiKey})`, pertanyaan: q }))
    ];
  },

  /**
   * Menyusun Payload Rekap ke Google Sheets (GAS)
   * Dilengkapi pengaman sessionStorage agar refresh halaman tidak mengirim data ganda.
   */
  async sendRekapToGAS(answers, userSession, evaluationResult) {
    if (!evaluationResult || evaluationResult.isInvalid) return;

    const kodeAkses = (userSession && (userSession.kode_akses || userSession.kode_kegiatan)) || "anon";
    const dedupeKey = `pats_rekap_sent_KS9_${kodeAkses}`;

    try {
      if (sessionStorage.getItem(dedupeKey) === "1") {
        console.log("Sistem Rekap KS9: Data sesi ini sudah terkirim sebelumnya (duplikasi dicegah).");
        return;
      }
    } catch (e) {
      // Abaikan jika sessionStorage dibatasi browser
    }

    // Rekap Top 1 dari masing-masing 4 Dimensi (format identik versi lama)
    const topSummary = Object.values(evaluationResult.topTraits || {})
      .filter(Boolean)
      .map(t => `${t.nama} (${t.persentase}%)`)
      .join(" | ");

    const arketipeTitle = evaluationResult.arketipe?.gelar || "Profil LAM Terpetakan";

    const now = new Date();
    const formattedTimestamp = now.getFullYear() + "-" +
      String(now.getMonth() + 1).padStart(2, "0") + "-" +
      String(now.getDate()).padStart(2, "0") + " " +
      String(now.getHours()).padStart(2, "0") + ":" +
      String(now.getMinutes()).padStart(2, "0") + ":" +
      String(now.getSeconds()).padStart(2, "0");

    const payload = {
      timestamp: formattedTimestamp,
      kode_akses: userSession?.kode_akses || "-",
      nama_lengkap: userSession?.nama_lengkap || "-",
      asal_instansi: userSession?.asal_instansi || "Sekolah / Universitas",
      daerah: `${userSession?.asal_kabupaten || ""}, ${userSession?.asal_provinsi || ""}`.replace(/^,\s*|\s*,\s*$/g, "") || "Umum",
      kode_modul: "KS9",
      skor_mentah: `Mean: ${evaluationResult.responsePattern?.stats?.rata_rata_persentase ?? "-"}% | Fleksibilitas: ${evaluationResult.flexibility?.level ?? "-"}`,
      standard_score: topSummary,
      kategori_hasil: `LAM: ${arketipeTitle}`,
      raw_answers: JSON.stringify(answers)
    };

    try {
      await fetch(REKAP_GAS_ENDPOINT, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      try {
        sessionStorage.setItem(dedupeKey, "1");
      } catch (e) {}
      console.log("Sistem Rekap KS9: Data pengerjaan LAM berhasil terkirim.");
    } catch (error) {
      console.error("Sistem Rekap Error KS9:", error);
    }
  }
};
