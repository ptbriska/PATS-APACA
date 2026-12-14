/* ==========================================================================
   PATS PORTAL - SCORING ENGINE KD6 (v2.0-Executive)
   APACA Work Burnout & Stress Indication Test (WBSIT)
   Modul Penilaian Psikometris, Ekstraktor Diagnostik & Automated Rekap System
   ========================================================================== */

const REKAP_GAS_ENDPOINT = "https://script.google.com/macros/s/AKfycbxMq4NjUbe0YCiYRrMXG4TvztEi8B7xpc04Te3JNNV7BBnQSCMFD1CgB0lRBUFDINWY/exec";

const KD6_Scoring = {
  /**
   * Menghitung Skor Mentah (RS), Indeks Stres Dimensi & Global,
   * Tipologi Lintas-Dimensi, Rasio Poros Tekanan, Sintesis Psikolog,
   * serta Peta Jalan Pemulihan berdasarkan rubrik.json v2.0.
   *
   * @param {object} answers - Objek jawaban { questionId: value }
   * @param {object} soalData - Master data dari soal.json (KD6)
   * @param {object} rubrikData - Master data dari rubrik.json (KD6 v2.0)
   */
  evaluate(answers, soalData, rubrikData) {
    const safeAnswers = answers || {};
    const safeRubrik = rubrikData || {};

    const rawScores = {
      "Work Anxiety": 0,
      "Emotional Exhaustion": 0,
      "Depersonalization / Cynicism": 0,
      "Workplace Pressure Source": 0
    };

    const itemCounts = {
      "Work Anxiety": 0,
      "Emotional Exhaustion": 0,
      "Depersonalization / Cynicism": 0,
      "Workplace Pressure Source": 0
    };

    const totalQuestions = (soalData && Array.isArray(soalData.questions))
      ? soalData.questions.length
      : 40;

    // 1. Uji Validitas Respons (Invariance Response Check)
    const answerValues = Object.values(safeAnswers);
    const totalAnswered = answerValues.length;
    const uniqueAnswers = new Set(answerValues.map(v => String(v)));

    const validityRubrik = safeRubrik.catatan_validitas_pengerjaan || {};
    if (totalAnswered >= 40 && uniqueAnswers.size === 1) {
      const invalidInfo = validityRubrik.invalid_invariance || {
        label: "Indikasi Respons Seragam (Perlu Pengisian Ulang)",
        deskripsi: "Flag: Potential Careless Responding (Jawaban terdeteksi seragam pada seluruh butir soal)."
      };
      return {
        isInvalid: true,
        message: invalidInfo.deskripsi,
        validityInfo: {
          status: "INVALID",
          label: invalidInfo.label,
          deskripsi: invalidInfo.deskripsi,
          totalAnswered: totalAnswered,
          totalQuestions: totalQuestions
        }
      };
    }

    // 2. Kalkulasi Skor Mentah (RS) dengan Bobot Favorable & Unfavorable
    // Favorable: STS=1, TS=2, S=3, SS=4
    // Unfavorable: STS=4, TS=3, S=2, SS=1
    let grandRawScore = 0;

    if (soalData && Array.isArray(soalData.questions)) {
      soalData.questions.forEach(q => {
        const ansVal = Number(safeAnswers[q.id]) || 1;
        let finalItemScore = ansVal;

        if (q.type === "Unfavorable") {
          finalItemScore = 5 - ansVal;
        }

        if (rawScores[q.kategori] !== undefined) {
          rawScores[q.kategori] += finalItemScore;
          itemCounts[q.kategori] += 1;
          grandRawScore += finalItemScore;
        }
      });
    }

    // 3. Hitung Indeks Stres Dimensi (%) & Ekstrak Konten Mendalam dari rubrik.json
    const dimensionPercentages = {};
    const dimensionLevels = {};
    const dimensionRows = [];
    const dimensionDetails = [];

    const dimRubrik = safeRubrik.rubrik_deskripsi_dimensi || {};

    for (const [kategori, rs] of Object.entries(rawScores)) {
      const count = itemCounts[kategori] || 10;
      const minDimScore = count * 1;
      const maxDimScore = count * 4;
      const range = maxDimScore - minDimScore;

      const rawPct = range > 0 ? Math.round(((rs - minDimScore) / range) * 100) : 0;
      const dimPct = Math.max(0, Math.min(100, rawPct));
      dimensionPercentages[kategori] = dimPct;

      // Kategorisasi Risiko Dimensi
      let levelText = "Rendah";
      let levelKey = "Rendah (0% - 35%)";
      if (dimPct >= 66) {
        levelText = "Tinggi";
        levelKey = "Tinggi (66% - 100%)";
      } else if (dimPct >= 36) {
        levelText = "Sedang";
        levelKey = "Sedang (36% - 65%)";
      }
      dimensionLevels[kategori] = levelText;

      // Baris tabel ringkasan (kompatibel dengan versi lama + tambahan metadata visual)
      const dimInfo = dimRubrik[kategori] || {};
      dimensionRows.push({
        dimensi: kategori,
        nama_singkat: dimInfo.nama_singkat || kategori,
        poros_faktor: dimInfo.poros_faktor || "-",
        rs: rs,
        max_rs: maxDimScore,
        percentage: dimPct,
        level: levelText
      });

      // Ekstrak seluruh field baru & lama dari analisis_tingkat_skor
      const dimAnalisis = (dimInfo.analisis_tingkat_skor && dimInfo.analisis_tingkat_skor[levelKey])
        ? dimInfo.analisis_tingkat_skor[levelKey]
        : {};

      const rencanaAksi = dimAnalisis.rencana_aksi || {};
      const panduanKom = dimAnalisis.panduan_komunikasi || {};

      dimensionDetails.push({
        kategori: kategori,
        judul_dimensi: dimInfo.judul_dimensi || kategori,
        nama_singkat: dimInfo.nama_singkat || kategori,
        poros_faktor: dimInfo.poros_faktor || "-",
        deskripsi_umum: dimInfo.deskripsi_umum || "-",
        rs: rs,
        max_rs: maxDimScore,
        percentage: dimPct,
        level: levelText,
        level_key: levelKey,
        kondisi: dimAnalisis.kondisi || "-",
        deskripsi_spesifik: dimAnalisis.deskripsi_spesifik || "-",
        manifestasi_harian: Array.isArray(dimAnalisis.manifestasi_harian) ? dimAnalisis.manifestasi_harian : [],
        coping_trap: dimAnalisis.coping_trap || "-",
        dampak_organisasional: dimAnalisis.dampak_organisasional || "-",
        pertanyaan_refleksi: dimAnalisis.pertanyaan_refleksi || "-",
        rekomendasi_pengembangan: dimAnalisis.rekomendasi_pengembangan || "-",
        rencana_aksi: {
          fase_7_hari: Array.isArray(rencanaAksi.fase_7_hari) ? rencanaAksi.fase_7_hari : [],
          fase_30_hari: Array.isArray(rencanaAksi.fase_30_hari) ? rencanaAksi.fase_30_hari : []
        },
        panduan_komunikasi: {
          konteks: panduanKom.konteks || "-",
          contoh_kalimat: panduanKom.contoh_kalimat || "-"
        }
      });
    }

    // 4. Hitung Indeks Stres Kerja Global (%)
    // Formula Manual Book KD6: Indeks (%) = (RStotal - 40) / 120 * 100
    const totalMin = totalQuestions * 1;
    const totalRange = totalQuestions * 3;
    const globalIndex = totalRange > 0
      ? Math.round(((grandRawScore - totalMin) / totalRange) * 100)
      : 0;
    const safeGlobalIndex = Math.max(0, Math.min(100, globalIndex));

    // 5. Norma & Kategorisasi Global (0-25%, 26-50%, 51-75%, 76-100%)
    const normaList = Array.isArray(safeRubrik.norma_kategorisasi_global)
      ? safeRubrik.norma_kategorisasi_global
      : [];

    let matchedNorm = {
      rentang_skor_persen: "0% - 25%",
      kategori: "Normal (Resiliensi Tinggi)",
      label_status: "OPTIMAL",
      deskripsi_kondisi: "Kondisi kesehatan mental kerja berada dalam taraf optimal.",
      implikasi_klinis_organisasi: "Risiko burnout sangat rendah.",
      tindakan_lanjutan: "Pencegahan rutin melalui pemeliharaan keseimbangan kerja.",
      rekomendasi_hr_organisasi: [
        "Pertahankan lingkungan kerja yang aman secara psikologis serta berikan apresiasi terukur."
      ],
      urgensi_konsultasi: "Tidak diperlukan intervensi klinis."
    };

    if (safeGlobalIndex >= 76) {
      matchedNorm = normaList.find(n => n.rentang_skor_persen === "76% - 100%") || matchedNorm;
    } else if (safeGlobalIndex >= 51) {
      matchedNorm = normaList.find(n => n.rentang_skor_persen === "51% - 75%") || matchedNorm;
    } else if (safeGlobalIndex >= 26) {
      matchedNorm = normaList.find(n => n.rentang_skor_persen === "26% - 50%") || matchedNorm;
    } else {
      matchedNorm = normaList.find(n => n.rentang_skor_persen === "0% - 25%") || matchedNorm;
    }

    // Protokol Red Flag berbasis threshold dari rubrik.json (default 76%)
    const redFlagRubrik = safeRubrik.protokol_intervensi_klinis || {};
    const redFlagThreshold = Number(redFlagRubrik.red_flag_threshold) || 76;
    const isRedFlag = safeGlobalIndex >= redFlagThreshold;

    // 6. Deteksi Peringkat Dimensi (Primary Driver, Secondary Driver, Protective Factor)
    const clinicalPriority = {
      "Emotional Exhaustion": 4,
      "Work Anxiety": 3,
      "Depersonalization / Cynicism": 2,
      "Workplace Pressure Source": 1
    };

    const sortedDimensions = [...dimensionDetails].sort((a, b) => {
      if (b.percentage !== a.percentage) return b.percentage - a.percentage;
      if (b.rs !== a.rs) return b.rs - a.rs;
      return (clinicalPriority[b.kategori] || 0) - (clinicalPriority[a.kategori] || 0);
    });

    const primaryDriver = sortedDimensions[0] || null;
    const secondaryDriver = sortedDimensions[1] || null;
    const protectiveFactor = sortedDimensions[sortedDimensions.length - 1] || null;
    const scoreSpread = (primaryDriver && protectiveFactor)
      ? (primaryDriver.percentage - protectiveFactor.percentage)
      : 0;

    // 7. Pemetaan Tipologi Profil Lintas-Dimensi (7 Archetypes)
    const profilDinamika = this._detectArchetype(
      dimensionPercentages,
      safeGlobalIndex,
      safeRubrik.profil_dinamika_lintas_dimensi || {}
    );

    // 8. Analisis Sumber Tekanan (Poros Internal vs. Eksternal / Relasional)
    const sumberTekanan = this._analyzePressureSource(
      dimensionPercentages,
      safeRubrik.analisis_sumber_tekanan || {}
    );

    // 9. Sintesis Narasi Eksekutif Psikolog (Clinical Executive Summary)
    const executiveSummary = this._buildExecutiveSummary({
      globalIndex: safeGlobalIndex,
      globalNorm: matchedNorm,
      primaryDriver: primaryDriver,
      protectiveFactor: protectiveFactor,
      scoreSpread: scoreSpread,
      profilDinamika: profilDinamika,
      sumberTekanan: sumberTekanan
    });

    // 10. Kompilasi Peta Jalan Pemulihan (7 Hari & 30 Hari) + Panduan Komunikasi
    const actionPlan = this._compileActionPlan(primaryDriver, secondaryDriver);
    const communicationGuides = this._compileCommunicationGuides(primaryDriver, secondaryDriver);

    // 11. Rekomendasi HR Kontekstual, Validitas, Batas Klinis, dan Identitas Psikolog PJ
    const validMeta = validityRubrik.valid || {
      label: "Pola Respons Valid & Konsisten",
      deskripsi: "Distribusi jawaban menunjukkan variasi yang wajar dan lolos uji konsistensi respons."
    };

    const hrRecommendations = Array.isArray(matchedNorm.rekomendasi_hr_organisasi) && matchedNorm.rekomendasi_hr_organisasi.length > 0
      ? matchedNorm.rekomendasi_hr_organisasi
      : ["Lakukan pemantauan berkala terhadap beban kerja dan komunikasi tim."];

    const psychologistInfo = safeRubrik.psikolog_penanggung_jawab || {
      nama: "Tim Asesmen APACA",
      sipp: "-"
    };

    const clinicalBoundaries = safeRubrik.panduan_batas_klinis || {
      judul: "Kapan Anda Perlu Berkonsultasi Langsung dengan Profesional?",
      pengantar: "",
      tanda_bahaya_klinis: [],
      catatan_disclaimer: ""
    };

    return {
      // Field inti (kompatibel penuh dengan versi lama & sendRekapToGAS)
      isInvalid: false,
      grandRawScore: grandRawScore,
      globalIndex: safeGlobalIndex,
      globalNorm: matchedNorm,
      isRedFlag: isRedFlag,
      rawScores: rawScores,
      dimensionPercentages: dimensionPercentages,
      dimensionLevels: dimensionLevels,
      dimensionRows: dimensionRows,
      dimensionDetails: dimensionDetails,

      // Field Diagnostik Eksekutif Baru (v2.0)
      versiRubrik: safeRubrik.versi_rubrik || "2.0-Executive",
      validityInfo: {
        status: "VALID",
        label: validMeta.label,
        deskripsi: validMeta.deskripsi,
        totalAnswered: totalAnswered,
        totalQuestions: totalQuestions
      },
      primaryDriver: primaryDriver,
      secondaryDriver: secondaryDriver,
      protectiveFactor: protectiveFactor,
      scoreSpread: scoreSpread,
      profilDinamika: profilDinamika,
      sumberTekanan: sumberTekanan,
      executiveSummary: executiveSummary,
      actionPlan: actionPlan,
      communicationGuides: communicationGuides,
      hrRecommendations: hrRecommendations,
      redFlagProtocol: {
        threshold: redFlagThreshold,
        pesan_darurat: redFlagRubrik.pesan_darurat || "",
        prosedur_penanganan: Array.isArray(redFlagRubrik.prosedur_penanganan) ? redFlagRubrik.prosedur_penanganan : []
      },
      clinicalBoundaries: clinicalBoundaries,
      psychologistInfo: psychologistInfo
    };
  },

  /**
   * Menentukan 1 dari 7 Tipologi Profil Burnout Lintas-Dimensi
   */
  _detectArchetype(pct, globalIndex, archetypeBank) {
    const WA = pct["Work Anxiety"] || 0;
    const EE = pct["Emotional Exhaustion"] || 0;
    const DC = pct["Depersonalization / Cynicism"] || 0;
    const WP = pct["Workplace Pressure Source"] || 0;

    const scores = [WA, EE, DC, WP];
    const highCount = scores.filter(v => v >= 66).length;
    const lowCount = scores.filter(v => v <= 35).length;

    let selectedKey = "transitional_strain";

    // Prioritas 1: Burnout Spektrum Penuh (3-4 dimensi tinggi, atau Red Flag dengan >= 2 dimensi tinggi)
    if (highCount >= 3 || (globalIndex >= 76 && highCount >= 2)) {
      selectedKey = "full_spectrum_burnout";
    }
    // Prioritas 2: Profil Tangguh & Prima (seluruh dimensi rendah)
    else if (lowCount === 4) {
      selectedKey = "resilient_thriving";
    }
    // Prioritas 3: Deteksi 4 pola kontras klinis spesifik
    else {
      const candidates = [];

      if (EE >= 66 && DC <= 65) {
        candidates.push({ key: "exhausted_achiever", primary: EE, gap: EE - DC });
      }
      if (DC >= 66 && EE <= 65) {
        candidates.push({ key: "disillusioned_quiet_quitter", primary: DC, gap: DC - EE });
      }
      if (WA >= 66 && WP <= 65) {
        candidates.push({ key: "hypervigilant_perfectionist", primary: WA, gap: WA - WP });
      }
      if (WP >= 66 && WA <= 65) {
        candidates.push({ key: "high_pressure_responder", primary: WP, gap: WP - WA });
      }

      if (candidates.length > 0) {
        // Pilih kandidat dengan skor dimensi pemicu tertinggi, lalu selisih kontras terbesar
        candidates.sort((a, b) => {
          const weightB = b.primary * 1.5 + b.gap;
          const weightA = a.primary * 1.5 + a.gap;
          return weightB - weightA;
        });
        selectedKey = candidates[0].key;
      } else {
        selectedKey = "transitional_strain";
      }
    }

    const matched = archetypeBank[selectedKey] || {};
    return {
      key: selectedKey,
      kode_profil: matched.kode_profil || "PROFIL-G",
      nama_profil: matched.nama_profil || "Transitional Stress & Adaptive Strain",
      julukan: matched.julukan || "Fase Ketegangan Menengah",
      ringkasan_pola: matched.ringkasan_pola || "-",
      dinamika_psikologis: matched.dinamika_psikologis || "-",
      blind_spot: matched.blind_spot || "-",
      prioritas_intervensi: matched.prioritas_intervensi || "-"
    };
  },

  /**
   * Membandingkan Poros Faktor Internal (WA + EE) vs. Eksternal/Relasional (WP + DC)
   */
  _analyzePressureSource(pct, sourceBank) {
    const WA = pct["Work Anxiety"] || 0;
    const EE = pct["Emotional Exhaustion"] || 0;
    const DC = pct["Depersonalization / Cynicism"] || 0;
    const WP = pct["Workplace Pressure Source"] || 0;

    const internalAvg = Math.round((WA + EE) / 2);
    const externalAvg = Math.round((WP + DC) / 2);
    const totalAvg = internalAvg + externalAvg;

    const internalShare = totalAvg > 0 ? Math.round((internalAvg / totalAvg) * 100) : 50;
    const externalShare = 100 - internalShare;
    const gap = internalAvg - externalAvg;

    let selectedKey = "seimbang_moderat_tinggi";
    if (internalAvg <= 35 && externalAvg <= 35) {
      selectedKey = "seimbang_rendah";
    } else if (gap >= 10) {
      selectedKey = "dominan_internal";
    } else if (gap <= -10) {
      selectedKey = "dominan_eksternal";
    } else {
      selectedKey = "seimbang_moderat_tinggi";
    }

    const matched = sourceBank[selectedKey] || {};
    return {
      key: selectedKey,
      internalAvg: internalAvg,
      externalAvg: externalAvg,
      internalShare: internalShare,
      externalShare: externalShare,
      gap: gap,
      label: matched.label || "Interaksi Faktor Internal & Eksternal",
      interpretasi: matched.interpretasi || "-",
      fokus_penanganan: matched.fokus_penanganan || "-"
    };
  },

  /**
   * Menyusun Narasi Ringkasan Eksekutif Psikolog (3 Kalimat Terstruktur)
   */
  _buildExecutiveSummary({ globalIndex, globalNorm, primaryDriver, protectiveFactor, scoreSpread, profilDinamika, sumberTekanan }) {
    const kategori = globalNorm.kategori || "-";
    const namaProfil = profilDinamika.nama_profil || "-";
    const julukan = profilDinamika.julukan || "-";

    const kalimat1 = `Dengan Indeks Stres Kerja Global sebesar ${globalIndex}% (${kategori}), profil psikologis Anda saat ini terpetakan dalam tipologi "${namaProfil}" — ${julukan}.`;

    let kalimat2 = "";
    if (primaryDriver && protectiveFactor) {
      if (scoreSpread <= 5) {
        kalimat2 = `Sebaran tekanan pada keempat dimensi cenderung merata di kisaran ${protectiveFactor.percentage}% hingga ${primaryDriver.percentage}%, sehingga tidak ada satu dimensi tunggal yang menyimpang jauh dibandingkan dimensi lainnya.`;
      } else {
        kalimat2 = `Titik tekan paling menonjol berada pada dimensi ${primaryDriver.nama_singkat} (${primaryDriver.percentage}% - ${primaryDriver.level}), sementara aspek yang saat ini paling menjaga keseimbangan Anda adalah ${protectiveFactor.nama_singkat} (${protectiveFactor.percentage}% - ${protectiveFactor.level}).`;
      }
    }

    const kalimat3 = `Dari sisi sumber pemicu, pola respons Anda menunjukkan kecenderungan "${sumberTekanan.label}" (Poros Internal ${sumberTekanan.internalAvg}% berbanding Poros Eksternal/Relasional ${sumberTekanan.externalAvg}%), sehingga strategi pemulihan perlu difokuskan secara tepat sasaran pada akar tersebut.`;

    return {
      narasi_lengkap: `${kalimat1} ${kalimat2} ${kalimat3}`.trim(),
      poin_kunci: [
        { label: "Tipologi Dominan", nilai: `${namaProfil} (${profilDinamika.kode_profil})` },
        { label: "Pemicu Utama (Skor Tertinggi)", nilai: primaryDriver ? `${primaryDriver.nama_singkat} (${primaryDriver.percentage}%)` : "-" },
        { label: "Faktor Pelindung (Skor Terendah)", nilai: protectiveFactor ? `${protectiveFactor.nama_singkat} (${protectiveFactor.percentage}%)` : "-" },
        { label: "Arah Sumber Tekanan", nilai: sumberTekanan.label }
      ]
    };
  },

  /**
   * Menyusun Peta Jalan Pemulihan Bertahap (7 Hari & 30 Hari) dari Dimensi Pemicu Utama & Sekunder
   */
  _compileActionPlan(primaryDriver, secondaryDriver) {
    const fase7Hari = [];
    const fase30Hari = [];

    if (primaryDriver && primaryDriver.rencana_aksi) {
      primaryDriver.rencana_aksi.fase_7_hari.forEach(item => {
        fase7Hari.push({
          sumber: primaryDriver.nama_singkat,
          prioritas: "Utama",
          aksi: item
        });
      });

      primaryDriver.rencana_aksi.fase_30_hari.forEach(item => {
        fase30Hari.push({
          sumber: primaryDriver.nama_singkat,
          prioritas: "Utama",
          aksi: item
        });
      });
    }

    // Tambahkan 1 aksi pelengkap dari dimensi tertinggi kedua jika berada pada taraf Sedang/Tinggi
    if (secondaryDriver && secondaryDriver.percentage >= 36 && secondaryDriver.rencana_aksi) {
      if (secondaryDriver.rencana_aksi.fase_7_hari.length > 0) {
        fase7Hari.push({
          sumber: secondaryDriver.nama_singkat,
          prioritas: "Pendukung",
          aksi: secondaryDriver.rencana_aksi.fase_7_hari[0]
        });
      }
      if (secondaryDriver.rencana_aksi.fase_30_hari.length > 0) {
        fase30Hari.push({
          sumber: secondaryDriver.nama_singkat,
          prioritas: "Pendukung",
          aksi: secondaryDriver.rencana_aksi.fase_30_hari[0]
        });
      }
    }

    return {
      fokus_dimensi_utama: primaryDriver ? primaryDriver.judul_dimensi : "-",
      fase_7_hari: fase7Hari,
      fase_30_hari: fase30Hari
    };
  },

  /**
   * Menyusun Panduan Kalimat Komunikasi Profesional (Boundary & Workload Script)
   */
  _compileCommunicationGuides(primaryDriver, secondaryDriver) {
    const guides = [];

    if (primaryDriver && primaryDriver.panduan_komunikasi && primaryDriver.panduan_komunikasi.contoh_kalimat !== "-") {
      guides.push({
        dimensi: primaryDriver.nama_singkat,
        level: primaryDriver.level,
        konteks: primaryDriver.panduan_komunikasi.konteks,
        contoh_kalimat: primaryDriver.panduan_komunikasi.contoh_kalimat
      });
    }

    if (
      secondaryDriver &&
      secondaryDriver.percentage >= 50 &&
      secondaryDriver.panduan_komunikasi &&
      secondaryDriver.panduan_komunikasi.contoh_kalimat !== "-"
    ) {
      guides.push({
        dimensi: secondaryDriver.nama_singkat,
        level: secondaryDriver.level,
        konteks: secondaryDriver.panduan_komunikasi.konteks,
        contoh_kalimat: secondaryDriver.panduan_komunikasi.contoh_kalimat
      });
    }

    return guides;
  },

  /**
   * Menyusun Payload dan Mengirimkan Hasil Rekap ke Google Sheets via GAS
   * (Format payload dipertahankan 100% agar sinkron dengan Spreadsheet eksisting)
   */
  async sendRekapToGAS(answers, userSession, evaluationResult) {
    if (!evaluationResult || evaluationResult.isInvalid) return;

    const skorMentahStr = Object.entries(evaluationResult.rawScores)
      .map(([kat, val]) => `${kat}: ${val}`)
      .join(", ");

    const indeksDimensiStr = Object.entries(evaluationResult.dimensionPercentages)
      .map(([kat, val]) => `${kat}: ${val}%`)
      .join(", ");

    const now = new Date();
    const formattedTimestamp = now.getFullYear() + "-" +
      String(now.getMonth() + 1).padStart(2, "0") + "-" +
      String(now.getDate()).padStart(2, "0") + " " +
      String(now.getHours()).padStart(2, "0") + ":" +
      String(now.getMinutes()).padStart(2, "0") + ":" +
      String(now.getSeconds()).padStart(2, "0");

    // Payload Standar Rekap (FORMAT_A) untuk KD6
    const payload = {
      timestamp: formattedTimestamp,
      kode_akses: userSession.kode_akses || "-",
      nama_lengkap: userSession.nama_lengkap || "-",
      asal_instansi: userSession.asal_instansi || "Khusus",
      daerah: `${userSession.asal_kabupaten || ""}, ${userSession.asal_provinsi || ""}`.replace(/^,\s*|\s*,\s*$/g, "") || "Umum",
      kode_modul: "KD6",
      skor_mentah: `RS Total: ${evaluationResult.grandRawScore} | (${skorMentahStr})`,
      standard_score: `Indeks Global: ${evaluationResult.globalIndex}% | (${indeksDimensiStr})`,
      kategori_hasil: `${evaluationResult.globalNorm.kategori} ${evaluationResult.isRedFlag ? "[RED FLAG]" : ""}`.trim(),
      raw_answers: JSON.stringify(answers)
    };

    try {
      fetch(REKAP_GAS_ENDPOINT, {
        method: "POST",
        mode: "no-cors",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      });
      console.log("Sistem Rekap: Data pengerjaan KD6 (WBSIT) berhasil terkirim ke Spreadsheet.");
    } catch (error) {
      console.error("Sistem Rekap Error KD6:", error);
    }
  }
};
