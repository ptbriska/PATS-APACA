/* ==========================================================================
   PATS PORTAL - SCORING ENGINE KU5: APACA General Behavior Preference Indicator (GBPI - DISC)
   Versi 2.0-Executive — Sinkron penuh dengan rubrik.json v2.0-Executive
   Modul Penilaian 24 Block Forced-Choice, Kalibrasi 3 Grafik, Analisis Adaptasi, & Profiling
   ========================================================================== */

const REKAP_GAS_ENDPOINT = "https://script.google.com/macros/s/AKfycbxMq4NjUbe0YCiYRrMXG4TvztEi8B7xpc04Te3JNNV7BBnQSCMFD1CgB0lRBUFDINWY/exec";

const KU5_Scoring = {
  /**
   * Helper: Menentukan informasi segmen & level key berdasarkan skor selisih (Diff: -24 s/d +24)
   */
  getSegmentDetail(diffVal, rubrikData) {
    const normaList = (rubrikData && Array.isArray(rubrikData.norma_kategorisasi_segmen))
      ? rubrikData.norma_kategorisasi_segmen
      : [];

    let levelKey = "seimbang";
    if (diffVal >= 7) levelKey = "sangat_tinggi";
    else if (diffVal >= 2) levelKey = "tinggi";
    else if (diffVal >= -1) levelKey = "seimbang";
    else if (diffVal >= -6) levelKey = "rendah";
    else levelKey = "sangat_rendah";

    const matchedNorma = normaList.find(n => diffVal >= n.min && diffVal <= n.max);

    if (matchedNorma) {
      return {
        levelKey,
        segmen: matchedNorma.segmen,
        kategori: matchedNorma.kategori,
        warna_badge: matchedNorma.warna_badge || "#475569",
        deskripsi: matchedNorma.deskripsi || "",
        rentang_skor_selisih: matchedNorma.rentang_skor_selisih || ""
      };
    }

    // Fallback defensif jika norma_kategorisasi_segmen tidak ditemukan
    const fallbackMap = {
      sangat_tinggi: { segmen: "Segmen 6 - 7 (Sangat Tinggi)", kategori: "Sangat Dominan", warna_badge: "#059669" },
      tinggi: { segmen: "Segmen 4 - 5 (Tinggi)", kategori: "Cenderung Di Atas Rata-Rata", warna_badge: "#0284c7" },
      seimbang: { segmen: "Segmen 3 (Garis Tengah / Midline)", kategori: "Fleksibel / Seimbang", warna_badge: "#d97706" },
      rendah: { segmen: "Segmen 1 - 2 (Rendah)", kategori: "Cenderung Di Bawah Rata-Rata", warna_badge: "#475569" },
      sangat_rendah: { segmen: "Segmen 0 (Sangat Rendah)", kategori: "Sangat Rendah", warna_badge: "#dc2626" }
    };

    return {
      levelKey,
      ...fallbackMap[levelKey],
      deskripsi: "",
      rentang_skor_selisih: ""
    };
  },

  /**
   * Helper: Analisis Pergeseran & Beban Adaptasi (Public Self / Most vs Core Self / Least Terkalibrasi)
   */
  analyzeAdaptationDynamics(mostScores, coreCalibrated, rubrikData) {
    const dims = ["D", "I", "S", "C"];
    const dimMeta = (rubrikData && rubrikData.dimensi_utama) ? rubrikData.dimensi_utama : {};
    const bebanRubrik = (rubrikData && rubrikData.analisis_beban_adaptasi) ? rubrikData.analisis_beban_adaptasi : {};

    let totalShiftDistance = 0;
    const activeShifts = [];

    dims.forEach(dim => {
      const mVal = mostScores[dim] || 0;
      const cVal = coreCalibrated[dim] || 0;
      const delta = mVal - cVal; // Positif = dipaksakan/ditingkatkan di publik; Negatif = diredam di publik
      totalShiftDistance += Math.abs(delta);

      if (Math.abs(delta) >= 4) {
        const dInfo = dimMeta[dim] || {};
        const dyn = dInfo.dinamika_adaptasi || {};
        const isAmplified = delta > 0;

        activeShifts.push({
          dim,
          nama_dimensi: dInfo.nama || dim,
          most: mVal,
          core: cVal,
          delta,
          tipe_pergeseran: isAmplified ? "Ditingkatkan di Lingkungan Publik" : "Diredam di Lingkungan Publik",
          badge_warna: isAmplified ? "#4f46e5" : "#d97706",
          narasi: isAmplified
            ? (dyn.jika_dipaksakan_di_publik || "Anda sedang menampilkan karakter dimensi ini lebih kuat dibanding sifat alami Anda.")
            : (dyn.jika_ditekan_di_publik || "Anda sedang menahan ekspresi alami dimensi ini untuk menyesuaikan diri dengan lingkungan.")
        });
      }
    });

    // Klasifikasi tingkat beban adaptasi berdasarkan total jarak pergeseran
    let loadLevel = "rendah";
    if (totalShiftDistance > 20) loadLevel = "tinggi";
    else if (totalShiftDistance >= 11) loadLevel = "sedang";

    const loadDetail = bebanRubrik[loadLevel] || {
      label: "Adaptasi Situasional",
      indikator: "Penyesuaian perilaku harian terhadap lingkungan.",
      narasi: "Terdapat dinamika penyesuaian antara perilaku kerja dan sifat instingtif Anda."
    };

    // Identifikasi Puncak Public Self vs Core Self
    const topPublicDim = [...dims].sort((a, b) => (mostScores[b] - mostScores[a]))[0];
    const topCoreDim = [...dims].sort((a, b) => (coreCalibrated[b] - coreCalibrated[a]))[0];
    const coreDimObj = dimMeta[topCoreDim] || {};

    return {
      loadLevel,
      loadDetail,
      totalShiftScore: totalShiftDistance,
      shiftIndexPercent: Math.min(100, Math.round((totalShiftDistance / 36) * 100)),
      topPublicDim,
      topCoreDim,
      isPersonaAligned: topPublicDim === topCoreDim,
      coreStressAnchor: {
        dim: topCoreDim,
        nama: coreDimObj.nama || `Dimensi ${topCoreDim}`,
        perilaku_bawah_tekanan: coreDimObj.perilaku_bawah_tekanan || "Cenderung kembali ke pola respons instingtif utama saat menghadapi tekanan berat."
      },
      activeShifts
    };
  },

  /**
   * Fungsi Utama Evaluasi KU5 (GBPI-DISC)
   */
  evaluate(answers, soalData, rubrikData) {
    if (!soalData || !Array.isArray(soalData.questions)) {
      return { isInvalid: true, message: "Data soal KU5 tidak ditemukan." };
    }

    if (!answers || Object.keys(answers).length === 0) {
      return { isInvalid: true, message: "Data jawaban peserta tidak ditemukan. Silakan kerjakan tes terlebih dahulu." };
    }

    const mostScores = { D: 0, I: 0, S: 0, C: 0 };
    const leastScores = { D: 0, I: 0, S: 0, C: 0 };

    const questionMap = new Map(soalData.questions.map(q => [q.id, q]));
    let invalidProtocolTriggered = false;
    let answeredCount = 0;

    // 1. Iterasi 24 Block Soal Forced-Choice
    for (let i = 1; i <= 24; i++) {
      const qObj = questionMap.get(i);
      if (!qObj) continue;

      let mostCode = null;
      let leastCode = null;

      if (answers[i]) {
        mostCode = answers[i].most || answers[i].M;
        leastCode = answers[i].least || answers[i].L;
      } else {
        mostCode = answers[`${i}_M`] || answers[`${i}_most`];
        leastCode = answers[`${i}_L`] || answers[`${i}_least`];
      }

      if (mostCode || leastCode) {
        answeredCount++;
      }

      // Validasi protokol: Opsi Most dan Least tidak boleh identik pada blok yang sama
      if (mostCode && leastCode && mostCode === leastCode) {
        invalidProtocolTriggered = true;
      }

      // Akumulasi Poin MOST (Public Self)
      if (mostCode && Array.isArray(qObj.options)) {
        const optM = qObj.options.find(o => o.code === mostCode);
        if (optM && optM.dimension && Object.prototype.hasOwnProperty.call(mostScores, optM.dimension)) {
          mostScores[optM.dimension] += 1;
        }
      }

      // Akumulasi Poin LEAST (Raw Count)
      if (leastCode && Array.isArray(qObj.options)) {
        const optL = qObj.options.find(o => o.code === leastCode);
        if (optL && optL.dimension && Object.prototype.hasOwnProperty.call(leastScores, optL.dimension)) {
          leastScores[optL.dimension] += 1;
        }
      }
    }

    if (answeredCount === 0) {
      return { isInvalid: true, message: "Belum ada jawaban valid yang terekam pada sesi KU5." };
    }

    if (invalidProtocolTriggered) {
      return {
        isInvalid: true,
        message: "Flag: INVALID RESPONSE PROTOCOL (Terdeteksi pemilihan opsi MOST dan LEAST pada pilihan yang sama)."
      };
    }

    // 2. Kalkulasi Core Self Terkalibrasi (24 - Least) & Mirror Self (Difference = Most - Least)
    const coreCalibrated = {
      D: 24 - leastScores.D,
      I: 24 - leastScores.I,
      S: 24 - leastScores.S,
      C: 24 - leastScores.C
    };

    const diffScores = {
      D: mostScores.D - leastScores.D,
      I: mostScores.I - leastScores.I,
      S: mostScores.S - leastScores.S,
      C: mostScores.C - leastScores.C
    };

    // 3. Penentuan Urutan Dimensi & Pola Profil DISC
    const sortedDiff = Object.entries(diffScores)
      .map(([dim, val]) => ({ dim, val }))
      .sort((a, b) => b.val - a.val);

    const top1 = sortedDiff[0];
    const top2 = sortedDiff[1];

    // Cek apakah seluruh dimensi berada di zona garis tengah / Midline (-1 s/d +1)
    const isAllMidline = sortedDiff.every(item => Math.abs(item.val) <= 1);

    let patternKey = "High_" + top1.dim;
    let isDualPattern = false;

    if (isAllMidline || top1.val <= 1) {
      patternKey = "Balanced_Adaptive";
    } else {
      const diffGap = top1.val - top2.val;
      if (top2.val >= 2 && diffGap <= 5) {
        const validPairs = ["DI_ID", "DS_SD", "DC_CD", "IS_SI", "IC_CI", "SC_CS"];
        const matched = validPairs.find(p => p.includes(top1.dim) && p.includes(top2.dim));
        if (matched) {
          patternKey = matched;
          isDualPattern = true;
        }
      }
    }

    // 4. Ekstraksi Nuansa Primer vs Sekunder
    const nuansaMap = (rubrikData && rubrikData.nuansa_primer_sekunder) ? rubrikData.nuansa_primer_sekunder : {};
    const orderedPairKey = `${top1.dim}${top2.dim}`;
    let primarySecondaryNuance = "";
    let primarySecondaryBadge = "";

    if (patternKey === "Balanced_Adaptive") {
      primarySecondaryBadge = `Profil Adaptif Seimbang • Kecenderungan Halus: ${top1.dim} & ${top2.dim}`;
      primarySecondaryNuance = `Keempat dimensi Anda berada pada zona keseimbangan situasional (Midline), dengan kecenderungan halus ke arah dimensi ${top1.dim} dan ${top2.dim}. Anda memiliki keluwesan tinggi untuk menyesuaikan pendekatan sesuai tuntutan peran.`;
    } else if (isDualPattern && nuansaMap[orderedPairKey]) {
      primarySecondaryBadge = `Dimensi Primer: ${top1.dim} (${top1.val > 0 ? "+" + top1.val : top1.val}) • Sekunder: ${top2.dim} (${top2.val > 0 ? "+" + top2.val : top2.val})`;
      primarySecondaryNuance = nuansaMap[orderedPairKey];
    } else {
      primarySecondaryBadge = `Dimensi Dominan Tunggal: ${top1.dim} (${top1.val > 0 ? "+" + top1.val : top1.val})`;
      primarySecondaryNuance = nuansaMap[orderedPairKey]
        ? `Kekuatan utama Anda berpusat kuat pada dimensi ${top1.dim}. ${nuansaMap[orderedPairKey]}`
        : `Fokus perilaku Anda terpusat secara konsisten pada karakteristik utama dimensi ${top1.dim} sebagai motor penggerak keputusan dan interaksi harian.`;
    }

    // 5. Ambil Rincian Lengkap Arketipe dari rubrik.json (dengan Fallback Lengkap Anti-Undefined)
    const polaList = (rubrikData && rubrikData.pola_kombinasi_disc) ? rubrikData.pola_kombinasi_disc : {};
    const rawProfile = polaList[patternKey] || polaList["High_" + top1.dim] || {};

    const profileDetail = {
      kode_pola: rawProfile.kode_pola || patternKey,
      nama_pola: rawProfile.nama_pola || "Profil DISC Adaptif",
      tagline_karakter: rawProfile.tagline_karakter || "Pemetaan gaya perilaku kerja, komunikasi, dan pengambilan keputusan.",
      ringkasan_perilaku: rawProfile.ringkasan_perilaku || "Profil perilaku kerja dan interaksi harian.",
      kekuatan_utama: Array.isArray(rawProfile.kekuatan_utama) ? rawProfile.kekuatan_utama : [],
      jebakan_kelebihan: rawProfile.jebakan_kelebihan || {
        judul: "Penggunaan Kekuatan Berlebihan",
        deskripsi: "Setiap kekuatan utama berpotensi menjadi titik lengah apabila digunakan secara ekstrem tanpa menyesuaikan situasi."
      },
      kelemahan_utama: Array.isArray(rawProfile.kelemahan_utama) ? rawProfile.kelemahan_utama : [],
      pola_pengambilan_keputusan: rawProfile.pola_pengambilan_keputusan || "-",
      gaya_komunikasi: rawProfile.gaya_komunikasi || "-",
      gaya_relasi: rawProfile.gaya_relasi || "-",
      gaya_belajar_kerja: rawProfile.gaya_belajar_kerja || "-",
      gaya_kepemimpinan: rawProfile.gaya_kepemimpinan || "-",
      peran_dalam_tim: rawProfile.peran_dalam_tim || {
        posisi_strategis: "Kontributor Tim",
        kontribusi_utama: "-"
      },
      dinamika_interaksi_antar_tipe: rawProfile.dinamika_interaksi_antar_tipe || {
        dengan_tipe_D: "-",
        dengan_tipe_I: "-",
        dengan_tipe_S: "-",
        dengan_tipe_C: "-"
      },
      panduan_komunikasi_praktis: rawProfile.panduan_komunikasi_praktis || {
        dos: [],
        donts: []
      },
      lingkungan_ideal: rawProfile.lingkungan_ideal || "-",
      lingkungan_tidak_ideal: rawProfile.lingkungan_tidak_ideal || "-",
      pemicu_motivasi: rawProfile.pemicu_motivasi || "-",
      pemicu_stres: rawProfile.pemicu_stres || "-",
      strategi_pemulihan_stres: rawProfile.strategi_pemulihan_stres || "-",
      peran_strategis_bisnis: rawProfile.peran_strategis_bisnis || {
        arketipe_bisnis: "-",
        penjelasan: "-"
      },
      potensi_karir: Array.isArray(rawProfile.potensi_karir) ? rawProfile.potensi_karir : [],
      rencana_aksi_30_hari: Array.isArray(rawProfile.rencana_aksi_30_hari) ? rawProfile.rencana_aksi_30_hari : [],
      saran_pengembangan: rawProfile.saran_pengembangan || "-"
    };

    // 6. Susun Analisis Personal Per 4 Dimensi (D - I - S - C)
    const dimRubrik = (rubrikData && rubrikData.dimensi_utama) ? rubrikData.dimensi_utama : {};
    const dimensionBreakdown = ["D", "I", "S", "C"].map(dim => {
      const dObj = dimRubrik[dim] || {};
      const mVal = mostScores[dim];
      const lVal = leastScores[dim];
      const cVal = coreCalibrated[dim];
      const dVal = diffScores[dim];
      const segInfo = this.getSegmentDetail(dVal, rubrikData);
      const levelMap = dObj.level_interpretasi || {};

      const shiftDelta = mVal - cVal;
      let shiftStatus = "aligned";
      let shiftNote = "Selaras antara perilaku kerja (Public Self) dan karakter alami Anda (Core Self).";

      if (shiftDelta >= 4) {
        shiftStatus = "amplified";
        shiftNote = (dObj.dinamika_adaptasi && dObj.dinamika_adaptasi.jika_dipaksakan_di_publik) || shiftNote;
      } else if (shiftDelta <= -4) {
        shiftStatus = "suppressed";
        shiftNote = (dObj.dinamika_adaptasi && dObj.dinamika_adaptasi.jika_ditekan_di_publik) || shiftNote;
      }

      return {
        dim,
        nama: dObj.nama || `Dimensi ${dim}`,
        fokus: dObj.fokus || "",
        most: mVal,
        least: lVal,
        coreCalibrated: cVal,
        diff: dVal,
        intensityPercent: Math.round(((dVal + 24) / 48) * 100),
        segmentInfo: segInfo,
        kataKunci: dVal >= 0 ? (dObj.kata_kunci_tinggi || []) : (dObj.kata_kunci_rendah || []),
        interpretasiPersonal: levelMap[segInfo.levelKey] || (dVal >= 0 ? dObj.skor_tinggi : dObj.skor_rendah) || "-",
        perilakuBawahTekanan: dObj.perilaku_bawah_tekanan || "-",
        shiftDelta,
        shiftStatus,
        shiftNote
      };
    });

    // 7. Analisis Dinamika Adaptasi & Beban Stres (Public Self vs Core Self)
    const adaptationAnalysis = this.analyzeAdaptationDynamics(mostScores, coreCalibrated, rubrikData);

    // 8. Metadata & Panduan Interpretasi Laporan dari rubrik.json
    const reportMeta = {
      kode_tes: (rubrikData && rubrikData.kode_tes) || "KU5",
      nama_tes: (rubrikData && rubrikData.nama_tes) || "APACA General Behavior Preference Indicator (GBPI - DISC)",
      informasi_umum: (rubrikData && rubrikData.informasi_umum) || "",
      panduan_membaca_laporan: (rubrikData && Array.isArray(rubrikData.panduan_membaca_laporan)) ? rubrikData.panduan_membaca_laporan : [],
      penjelasan_grafik: (rubrikData && rubrikData.penjelasan_grafik) || {},
      panduan_interpretasi: (rubrikData && rubrikData.panduan_interpretasi) || {
        catatan_penggunaan: "",
        validitas_profil: "",
        etika_asesmen: ""
      },
      psikolog_penanggung_jawab: (rubrikData && rubrikData.psikolog_penanggung_jawab) || {
        nama: "Tim Asesmen APACA",
        sipp: "-"
      }
    };

    return {
      isInvalid: false,
      patternKey,
      isDualPattern,
      primarySecondaryBadge,
      primarySecondaryNuance,
      rawScores: {
        most: mostScores,
        least: leastScores,
        coreCalibrated: coreCalibrated,
        diff: diffScores
      },
      sortedDiff,
      profileDetail,
      dimensionBreakdown,
      adaptationAnalysis,
      reportMeta
    };
  },

  /**
   * Mengirimkan Hasil Rekap KU5 ke Google Apps Script (Kompatibel Penuh dengan Sheet Existing)
   */
  async sendRekapToGAS(answers, userSession, evaluationResult) {
    if (!evaluationResult || evaluationResult.isInvalid) return;

    const m = evaluationResult.rawScores.most;
    const l = evaluationResult.rawScores.least;
    const d = evaluationResult.rawScores.diff;
    const adapt = evaluationResult.adaptationAnalysis;

    const mostStr = `M(D:${m.D}, I:${m.I}, S:${m.S}, C:${m.C})`;
    const leastStr = `L(D:${l.D}, I:${l.I}, S:${l.S}, C:${l.C})`;
    const diffStr = `Diff(D:${d.D}, I:${d.I}, S:${d.S}, C:${d.C})`;
    const adaptStr = adapt ? ` | AdaptLoad:${adapt.loadLevel.toUpperCase()}(${adapt.totalShiftScore})` : "";

    const now = new Date();
    const formattedTimestamp = now.getFullYear() + "-" +
      String(now.getMonth() + 1).padStart(2, '0') + "-" +
      String(now.getDate()).padStart(2, '0') + " " +
      String(now.getHours()).padStart(2, '0') + ":" +
      String(now.getMinutes()).padStart(2, '0') + ":" +
      String(now.getSeconds()).padStart(2, '0');

    const payload = {
      timestamp: formattedTimestamp,
      kode_akses: userSession.kode_akses || "-",
      nama_lengkap: userSession.nama_lengkap || "-",
      asal_instansi: userSession.asal_instansi || "Umum",
      daerah: `${userSession.asal_kabupaten || ''}, ${userSession.asal_provinsi || ''}`.replace(/^,\s*|\s*,\s*$/g, '') || "Umum",
      kode_modul: "KU5",
      skor_mentah: `Pola DISC: ${evaluationResult.patternKey} (${evaluationResult.profileDetail.nama_pola})`,
      standard_score: `${mostStr} | ${leastStr} | ${diffStr}${adaptStr}`,
      kategori_hasil: `Profil: ${evaluationResult.profileDetail.nama_pola} [${evaluationResult.primarySecondaryBadge}]`,
      raw_answers: JSON.stringify(answers)
    };

    try {
      fetch(REKAP_GAS_ENDPOINT, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      console.log("Sistem Rekap KU5 v2.0: Data DISC lengkap berhasil terkirim.");
    } catch (error) {
      console.error("Sistem Rekap Error KU5:", error);
    }
  }
};
