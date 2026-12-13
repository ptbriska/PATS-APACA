/* ==========================================================================
   PATS PORTAL - SCORING ENGINE KU3: APACA Digital Behavior & Literacy Inventory (ADLIT)
   Modul Penilaian Hybrid Format, Dual-Score (ILD & IRAD), Matriks 2D 4-Zona,
   Normalisasi Polaritas Grafik, & Ekstraktor Diagnostik Mendalam (Lintas Usia)
   ========================================================================== */

const REKAP_GAS_ENDPOINT = "https://script.google.com/macros/s/AKfycbxMq4NjUbe0YCiYRrMXG4TvztEi8B7xpc04Te3JNNV7BBnQSCMFD1CgB0lRBUFDINWY/exec";

const KU3_Scoring = {
  /**
   * Helper untuk mengganti placeholder dinamis pada template narasi rubrik.json
   */
  interpolateTemplate(templateStr, replacements) {
    if (!templateStr || typeof templateStr !== "string") return "-";
    return templateStr.replace(/\{(\w+)\}/g, (match, key) => {
      return replacements[key] !== undefined ? replacements[key] : match;
    });
  },

  /**
   * Mengevaluasi seluruh jawaban tes KU3 (ADLIT) dan mengekstrak laporan diagnostik lengkap
   * @param {Object} answers - Map jawaban user { 1: val, ..., 40: val }
   * @param {Object} soalData - Data dari soal.json
   * @param {Object} rubrikData - Data dari rubrik.json terbaru
   * @param {Object} [userSession] - Opsional sesi user untuk personalisasi nama dalam sintesis
   */
  evaluate(answers, soalData, rubrikData, userSession = null) {
    if (!soalData || !soalData.questions) {
      return { isInvalid: true, message: "Data soal tidak ditemukan." };
    }

    const safeRubrik = rubrikData || {};
    const questionMap = new Map(soalData.questions.map(q => [q.id, q]));

    // 1. Invariance Response Check (40 item)
    const totalAnswered = Object.keys(answers || {}).length;
    const uniqueAnswers = new Set(Object.values(answers || {}));
    if (totalAnswered >= 40 && uniqueAnswers.size === 1) {
      return {
        isInvalid: true,
        message: "Flag: INVALID - CARELESS RESPONDING (Jawaban terdeteksi seragam pada seluruh 40 butir soal)."
      };
    }

    // Inisialisasi Skor Mentah
    let rsLiterasiTotal = 0; // Item 1 - 25 (Min = 25, Max = 100)
    let rsAdiksiTotal = 0;   // Item 26 - 40 (Min = 15, Max = 60)

    const dimensionRaw = {
      "Etika & Etiket Digital": 0,
      "Berpikir Kritis Informasi": 0,
      "Keamanan & Privasi": 0,
      "Screening Adiksi Screen-Time": 0
    };

    const dimensionMin = {
      "Etika & Etiket Digital": 5,         // 5 item x 1 pt
      "Berpikir Kritis Informasi": 5,     // 5 item x 1 pt
      "Keamanan & Privasi": 15,           // 15 item x 1 pt
      "Screening Adiksi Screen-Time": 15  // 15 item x 1 pt
    };

    const dimensionMax = {
      "Etika & Etiket Digital": 20,        // 5 item x 4 pt
      "Berpikir Kritis Informasi": 20,    // 5 item x 4 pt
      "Keamanan & Privasi": 60,           // 15 item x 4 pt
      "Screening Adiksi Screen-Time": 60  // 15 item x 4 pt
    };

    // 2. Akumulasi Skor per Item
    for (let i = 1; i <= 40; i++) {
      const userVal = answers[i];
      const qObj = questionMap.get(i);

      if (qObj && userVal !== undefined) {
        let points = 0;

        if (qObj.type === "case_study") {
          const selectedOpt = (qObj.options || []).find(opt => opt.code === userVal);
          points = selectedOpt ? selectedOpt.point : 1;
        } else {
          points = Number(userVal) || 1;
        }

        if (dimensionRaw[qObj.dimensi] !== undefined) {
          dimensionRaw[qObj.dimensi] += points;
        }

        if (i <= 25) {
          rsLiterasiTotal += points;
        } else {
          rsAdiksiTotal += points;
        }
      }
    }

    // 3. KALKULASI INDEKS UTAMA
    // Formula ILD = ((RSlit - 25) / 75) * 100 (Skala 0 - 100%)
    const ildScore = Math.max(0, Math.min(100, Math.round(((rsLiterasiTotal - 25) / 75) * 100)));

    // IRAD = Skor Mentah Adiksi (Skala 15 - 60)
    const iradScore = Math.max(15, Math.min(60, rsAdiksiTotal));

    // 4. NORMA ILD & IRAD
    const normaILDList = safeRubrik.norma_ild || [];
    const matchedILDNorm = normaILDList.find(n =>
      ildScore >= 81 ? n.rentang_skor_persen === "81% - 100%" :
      ildScore >= 61 ? n.rentang_skor_persen === "61% - 80%" :
      ildScore >= 41 ? n.rentang_skor_persen === "41% - 60%" :
                       n.rentang_skor_persen === "0% - 40%"
    ) || {};

    const normaIRADList = safeRubrik.norma_irad || [];
    const matchedIRADNorm = normaIRADList.find(n =>
      iradScore >= 40 ? n.rentang_skor_mentah === "40 - 60" :
      iradScore >= 27 ? n.rentang_skor_mentah === "27 - 39" :
                        n.rentang_skor_mentah === "15 - 26"
    ) || {};

    // Sistem Peringatan Dini Zona Kuning (IRAD 27 - 39)
    const isWaspadaZone = iradScore >= 27 && iradScore <= 39;
    const earlyWarning = isWaspadaZone ? (safeRubrik.peringatan_dini_waspada || null) : null;

    // 5. PENENTUAN ZONA MATRIKS 2D (Zone A - D)
    const zoneMatrix = safeRubrik.matriks_zona_profil || {};
    let activeZoneKey = "Zone_D";

    if (ildScore <= 60 && iradScore >= 40) {
      activeZoneKey = "Zone_A"; // BAHAYA
    } else if (ildScore >= 61 && iradScore >= 40) {
      activeZoneKey = "Zone_B"; // KERENTANAN
    } else if (ildScore <= 60 && iradScore <= 39) {
      activeZoneKey = "Zone_C"; // POLOS
    } else {
      activeZoneKey = "Zone_D"; // AMAN
    }

    const activeZone = zoneMatrix[activeZoneKey] || {
      kode_zona: activeZoneKey,
      nama_zona: "Zona Tidak Terdefinisi",
      deskripsi_klinis: "-",
      risiko_utama: "-",
      rekomendasi_penanganan: "-"
    };

    // 6. BREAKDOWN 4 DIMENSI DENGAN NORMALISASI MIN-MAX & POLARITAS GRAFIK
    const dimensionScores = {};      // Persentase murni masing-masing dimensi (0 - 100%)
    const dimensionChartScores = {}; // Persentase searah positif untuk grafik (makin tinggi = makin sehat)
    const dimensionRows = [];
    const rubrikDim = safeRubrik.rubrik_dimensi || {};

    for (const [dimKey, rs] of Object.entries(dimensionRaw)) {
      const minPt = dimensionMin[dimKey] || 5;
      const maxPt = dimensionMax[dimKey] || 20;
      const dimInfo = rubrikDim[dimKey] || {};
      const isAdiksiDim = dimInfo.polaritas === "negatif_adiksi";

      // Normalisasi skala 0% - 100% murni
      const rawPct = Math.max(0, Math.min(100, Math.round(((rs - minPt) / (maxPt - minPt)) * 100)));

      // Untuk dimensi adiksi, skor kesehatan/kontrol diri adalah kebalikannya (100 - rawPct)
      const healthPct = isAdiksiDim ? (100 - rawPct) : rawPct;

      // Penentuan level interpretasi (tinggi / sedang / rendah)
      let levelKey = "sedang";
      if (isAdiksiDim) {
        // Sinkron dengan batas IRAD: <=26 rendah, 27-39 sedang, >=40 tinggi
        levelKey = iradScore >= 40 ? "tinggi" : iradScore >= 27 ? "sedang" : "rendah";
      } else {
        levelKey = rawPct >= 70 ? "tinggi" : rawPct >= 45 ? "sedang" : "rendah";
      }

      const levelData = (dimInfo.level_interpretasi && dimInfo.level_interpretasi[levelKey]) || {};

      dimensionScores[dimKey] = rawPct;
      dimensionChartScores[dimKey] = healthPct;

      dimensionRows.push({
        dimensi: dimKey,
        judul: dimInfo.judul || dimKey,
        labelGrafik: dimInfo.label_grafik || dimKey,
        polaritas: dimInfo.polaritas || "positif",
        rs: rs,
        minRs: minPt,
        maxRs: maxPt,
        percentage: rawPct,       // Skor dimensi asli (untuk tabel & rekap GAS)
        healthScore: healthPct,   // Skor searah positif (untuk chart & komparasi kekuatan/kelemahan)
        levelKey: levelKey,
        levelStatus: levelData.label_status || levelKey.toUpperCase(),
        evaluasiPerilaku: levelData.evaluasi_perilaku || dimInfo.deskripsi || "-",
        fokusPerbaikan: levelData.fokus_perbaikan || "-",
        indikatorHarian: levelData.indikator_harian || "-",
        deskripsi: dimInfo.deskripsi || "-",
        profilKekuatan: dimInfo.profil_kekuatan || "-",
        profilBlindSpot: dimInfo.profil_blind_spot || {}
      });
    }

    // 7. ANALISIS KEKUATAN UTAMA (SUPERPOWER) & TITIK RAWAN (BLIND SPOT)
    const sortedByHealth = [...dimensionRows].sort((a, b) => b.healthScore - a.healthScore);
    const strongestDim = sortedByHealth[0] || dimensionRows[0];
    const weakestDim = sortedByHealth[sortedByHealth.length - 1] || dimensionRows[dimensionRows.length - 1];

    // 8. DETEKSI POLA SILANG ANTAR-DIMENSI (CROSS-DIMENSION INSIGHT)
    const etikaPct = dimensionScores["Etika & Etiket Digital"] || 0;
    const kritisPct = dimensionScores["Berpikir Kritis Informasi"] || 0;
    const privasiPct = dimensionScores["Keamanan & Privasi"] || 0;
    const polaBank = safeRubrik.pola_silang_dimensi || {};

    let polaKey = "default_variatif";
    if (iradScore >= 40 && ildScore <= 60) {
      polaKey = "adiksi_tinggi_literasi_rendah";
    } else if (kritisPct >= 65 && iradScore >= 40) {
      polaKey = "kritis_tinggi_adiksi_tinggi";
    } else if (etikaPct >= 65 && privasiPct < 55) {
      polaKey = "etika_tinggi_privasi_rendah";
    } else if (privasiPct >= 65 && etikaPct < 55) {
      polaKey = "privasi_tinggi_etika_rendah";
    } else if (ildScore >= 70 && iradScore <= 26 && weakestDim.healthScore >= 60) {
      polaKey = "seimbang_optimal";
    }

    const polaSilang = polaBank[polaKey] || {
      judul: "Profil Perkembangan Digital yang Dinamis",
      narasi: "-"
    };

    // 9. SINTESIS PSIKOLOG & PESAN PERSONAL TERINTERPOLASI
    const participantName = (userSession && userSession.nama_lengkap && userSession.nama_lengkap.trim() !== "")
      ? userSession.nama_lengkap.trim()
      : "Peserta";

    const templateVars = {
      nama: participantName,
      ild: ildScore,
      irad: iradScore,
      kekuatan_utama: strongestDim ? strongestDim.judul : "-",
      titik_rawan: weakestDim ? weakestDim.judul : "-"
    };

    const sintesisPsikolog = this.interpolateTemplate(
      activeZone.template_sintesis_psikolog,
      templateVars
    );

    const rawPesanPersonal = activeZone.pesan_personal || {};
    const pesanPersonal = {
      judul: rawPesanPersonal.judul || "Catatan Refleksi Personal",
      isi: this.interpolateTemplate(rawPesanPersonal.isi, templateVars),
      tantangan_mingguan: rawPesanPersonal.tantangan_mingguan || "-"
    };

    // 10. PANDUAN STRATEGIS & RENCANA AKSI 7 HARI SESUAI ZONA
    const panduanEdukasi = activeZone.panduan_spesifik || safeRubrik.panduan_edukasi || {};
    const panduanKomunikasiMandiri = activeZone.panduan_komunikasi_mandiri || {};
    const rencanaAksi7Hari = activeZone.rencana_aksi_7_hari || [];
    const indikatorPerilakuHarian = matchedIRADNorm.indikator_perilaku_harian || [];

    // 11. IDENTITAS INSTRUMEN & PENANGGUNG JAWAB
    const penanggungJawab = safeRubrik.psikolog_penanggung_jawab || {
      nama: "Tim Asesmen APACA",
      sipp: "-"
    };

    return {
      isInvalid: false,
      meta: {
        kodeTes: safeRubrik.kode_tes || "KU3",
        namaTes: safeRubrik.nama_tes || "APACA Digital Behavior & Literacy Inventory (ADLIT)",
        informasiUmum: safeRubrik.informasi_umum || "-",
        penanggungJawab: penanggungJawab
      },
      rsLiterasiTotal: rsLiterasiTotal,
      rsAdiksiTotal: rsAdiksiTotal,
      ildScore: ildScore,
      iradScore: iradScore,
      matchedILDNorm: matchedILDNorm,
      matchedIRADNorm: matchedIRADNorm,
      isWaspadaZone: isWaspadaZone,
      earlyWarning: earlyWarning,
      activeZoneKey: activeZoneKey,
      activeZone: activeZone,
      sintesisPsikolog: sintesisPsikolog,
      dimensionScores: dimensionScores,
      dimensionChartScores: dimensionChartScores,
      dimensionRows: dimensionRows,
      strongestDim: strongestDim,
      weakestDim: weakestDim,
      polaSilang: polaSilang,
      indikatorPerilakuHarian: indikatorPerilakuHarian,
      pesanPersonal: pesanPersonal,
      panduanKomunikasiMandiri: panduanKomunikasiMandiri,
      rencanaAksi7Hari: rencanaAksi7Hari,
      panduanEdukasi: panduanEdukasi
    };
  },

  /**
   * Mengirimkan Hasil Rekap KU3 ke Google Apps Script
   */
  async sendRekapToGAS(answers, userSession, evaluationResult) {
    if (!evaluationResult || evaluationResult.isInvalid) return;

    const dimStr = Object.entries(evaluationResult.dimensionScores)
      .map(([d, p]) => `${d}: ${p}%`)
      .join(", ");

    const now = new Date();
    const formattedTimestamp = now.getFullYear() + "-" +
      String(now.getMonth() + 1).padStart(2, '0') + "-" +
      String(now.getDate()).padStart(2, '0') + " " +
      String(now.getHours()).padStart(2, '0') + ":" +
      String(now.getMinutes()).padStart(2, '0') + ":" +
      String(now.getSeconds()).padStart(2, '0');

    const payload = {
      timestamp: formattedTimestamp,
      kode_akses: (userSession && userSession.kode_akses) || "-",
      nama_lengkap: (userSession && userSession.nama_lengkap) || "-",
      asal_instansi: (userSession && userSession.asal_instansi) || "Umum / Instansi",
      daerah: `${(userSession && userSession.asal_kabupaten) || ''}, ${(userSession && userSession.asal_provinsi) || ''}`.replace(/^,\s*|\s*,\s*$/g, '') || "Umum",
      kode_modul: "KU3",
      skor_mentah: `ILD: ${evaluationResult.ildScore}% | IRAD: ${evaluationResult.iradScore} | Zona: ${evaluationResult.activeZone.kode_zona}`,
      standard_score: `4 Dimensi: (${dimStr}) | Dominan: ${evaluationResult.strongestDim.labelGrafik} | Fokus: ${evaluationResult.weakestDim.labelGrafik}`,
      kategori_hasil: `ILD: ${evaluationResult.matchedILDNorm.label_status} | IRAD: ${evaluationResult.matchedIRADNorm.label_status}`,
      raw_answers: JSON.stringify(answers)
    };

    try {
      fetch(REKAP_GAS_ENDPOINT, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      console.log("Sistem Rekap KU3: Data ADLIT berhasil terkirim.");
    } catch (error) {
      console.error("Sistem Rekap Error KU3:", error);
    }
  }
};
