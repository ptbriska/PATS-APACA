/* ==========================================================================
   PATS PORTAL - SCORING ENGINE KS8: APACA Work Critical Thinking Test (WCTL)
   Modul Penilaian Kognitif Mendalam, Diagnostik Profil & Rekap Otomatis GAS
   Sinkronisasi Penuh dengan rubrik.json (Comprehensive Cognitive Profiler)
   ========================================================================== */

const REKAP_GAS_ENDPOINT = "https://script.google.com/macros/s/AKfycbxMq4NjUbe0YCiYRrMXG4TvztEi8B7xpc04Te3JNNV7BBnQSCMFD1CgB0lRBUFDINWY/exec";

const KS8_Scoring = {
  /**
   * Fungsi helper matematika: menghitung Persentil (1 - 99) dari Z-Score
   * Menggunakan pendekatan Abramowitz & Stegun (akurasi tinggi untuk kurva normal)
   */
  _zToPercentile(z) {
    const sign = z < 0 ? -1 : 1;
    const x = Math.abs(z) / Math.sqrt(2);
    const t = 1 / (1 + 0.3275911 * x);
    const a1 = 0.254829592;
    const a2 = -0.284496736;
    const a3 = 1.421413741;
    const a4 = -1.453152027;
    const a5 = 1.061405429;
    const erf = 1 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);
    const cdf = 0.5 * (1 + sign * erf);
    return Math.max(1, Math.min(99, Math.round(cdf * 100)));
  },

  /**
   * Helper: menentukan key tier 3-level untuk rubrik dinamis
   */
  _getTierKey(pct) {
    if (pct >= 70) return "tinggi";
    if (pct >= 55) return "sedang";
    return "rendah";
  },

  /**
   * Helper: menentukan label 5-level akurasi dimensi
   */
  _getDimLevelLabel(pct) {
    if (pct >= 80) return "Sangat Tinggi";
    if (pct >= 70) return "Tinggi";
    if (pct >= 55) return "Sedang";
    if (pct >= 40) return "Rendah";
    return "Sangat Rendah";
  },

  /**
   * Helper: memilih Cognitive Archetype berdasarkan CTI, spread, pilar RED, & klaster dimensi
   */
  _resolveArchetypeKey(safeCTI, spread, redScores, dimScores) {
    const { R, E, D } = redScores;
    const inf = dimScores["Inference"] || 0;
    const assump = dimScores["Recognition of Assumptions"] || 0;
    const ded = dimScores["Deduction"] || 0;
    const interp = dimScores["Interpretation"] || 0;
    const evalArg = dimScores["Evaluation of Arguments"] || 0;

    // 1. Kategori Elite atau Tinggi & Sangat Seimbang -> Executive Strategist
    if (safeCTI >= 86 || (safeCTI >= 72 && spread <= 20 && R >= 70 && E >= 70 && D >= 70)) {
      return "executive_strategist";
    }

    // 2. Di bawah ambang operasional -> Intuitive Decider
    if (safeCTI < 56) {
      return "intuitive_decider";
    }

    // 3. Evaluasi klaster spesialisasi kognitif
    const skepticAvg = (assump + evalArg) / 2;
    const logicianAvg = (ded + interp) / 2;
    const integratorAvg = (inf + interp) / 2;
    const maxDim = Math.max(inf, assump, ded, interp, evalArg);

    // Jika berada di rentang Sedang (56-71%) tanpa lonjakan spesialisasi tajam -> Structured Executor
    if (safeCTI < 72 && (maxDim < 75 || spread < 20)) {
      return "structured_executor";
    }

    // Pilih spesialisasi dominan
    if (skepticAvg >= logicianAvg && skepticAvg >= integratorAvg) {
      return "strategic_skeptic";
    }
    if (logicianAvg >= integratorAvg && ded >= inf) {
      return "rigorous_logician";
    }
    return "evidence_integrator";
  },

  /**
   * Helper: menyusun narasi alur berpikir RED Model dari hulu ke hilir
   */
  _buildRedFlowNarrative(rScore, eScore, dScore) {
    const rTier = this._getTierKey(rScore);
    const eTier = this._getTierKey(eScore);
    const dTier = this._getTierKey(dScore);

    if (rTier === "tinggi" && eTier === "tinggi" && dTier === "tinggi") {
      return "Alur berpikir Anda bekerja kokoh secara menyeluruh: tajam menyaring asumsi di hulu (R), objektif saat menimbang pro-kontra argumen (E), dan presisi ketika mengunci kesimpulan akhir (D).";
    }
    if (rTier === "rendah" && dTier === "tinggi") {
      return "Pola menarik terlihat pada alur nalar Anda: eksekusi penarikan kesimpulan di hilir (D) tergolong tajam, namun penyaringan asumsi di hulu (R) masih longgar. Artinya, Anda sangat akurat mengolah data, tetapi perlu waspada agar tidak mengolah premis awal yang keliru.";
    }
    if (rTier === "tinggi" && dTier === "rendah") {
      return "Anda sangat peka mendeteksi asumsi tersembunyi di tahap awal (R), tetapi ketepatan saat merangkum bukti menjadi kesimpulan akhir (D) masih perlu diperkuat agar temuan kritis Anda menghasilkan keputusan yang presisi.";
    }
    if (eTier === "tinggi" && (rTier !== "tinggi" || dTier !== "tinggi")) {
      return "Kekuatan utama Anda bertumpu pada objektivitas evaluasi argumen (E). Anda handal dalam diskusi dan debat rasional, namun menyempurnakan deteksi asumsi awal (R) dan ketelitian penarikan kesimpulan (D) akan membuat keputusan Anda jauh lebih menyeluruh.";
    }
    if (rTier === "rendah" && eTier === "rendah" && dTier === "rendah") {
      return "Ketiga tahap alur berpikir (deteksi asumsi, evaluasi argumen, dan penarikan kesimpulan) saat ini sama-sama memerlukan penguatan fondasi. Mulailah secara berurutan dari hulu: biasakan memeriksa asumsi dan bukti tertulis sebelum menyimpulkan.";
    }
    return "Alur berpikir kritis Anda berjalan cukup fungsional dengan variasi ketajaman di antara tahap hulu (deteksi asumsi), tengah (evaluasi argumen), dan hilir (penarikan kesimpulan). Memperkuat pilar dengan skor terendah akan memberikan efek ungkit terbesar bagi kualitas keputusan Anda.";
  },

  /**
   * Helper: memeriksa validitas & konsistensi pola jawaban peserta
   */
  _checkAnswerValidity(answers, soalData, totalQuestions) {
    const questions = (soalData && Array.isArray(soalData.questions)) ? soalData.questions : [];
    const safeAnswers = answers || {};
    let answeredCount = 0;
    const globalOptionFreq = {};
    const dimOptionsMap = {};

    questions.forEach(q => {
      const val = safeAnswers[q.id];
      const hasAnswer = val !== undefined && val !== null && String(val).trim() !== "";
      if (hasAnswer) {
        answeredCount += 1;
        const strVal = String(val).trim();
        globalOptionFreq[strVal] = (globalOptionFreq[strVal] || 0) + 1;

        if (!dimOptionsMap[q.kategori]) dimOptionsMap[q.kategori] = [];
        dimOptionsMap[q.kategori].push(strVal);
      }
    });

    const unansweredCount = Math.max(0, totalQuestions - answeredCount);
    const completionRate = totalQuestions > 0 ? Math.round((answeredCount / totalQuestions) * 100) : 0;

    // Deteksi pola monoton (menjawab 1 opsi sama terus-menerus pada banyak dimensi)
    let monotonousDimensions = 0;
    Object.values(dimOptionsMap).forEach(ansList => {
      if (ansList.length >= 6) {
        const uniqueCount = new Set(ansList).size;
        if (uniqueCount === 1) monotonousDimensions += 1;
      }
    });

    const maxSingleOptionCount = Object.values(globalOptionFreq).reduce((m, c) => Math.max(m, c), 0);
    const singleOptionDominancePct = answeredCount > 0 ? Math.round((maxSingleOptionCount / answeredCount) * 100) : 0;

    const catatan = [];
    let status = "Valid & Optimal";
    let levelBadge = "valid";

    if (answeredCount === 0) {
      status = "Belum Ada Jawaban Tercatat";
      levelBadge = "warning";
      catatan.push("Tidak ditemukan data jawaban peserta pada sesi ini (0 soal terjawab). Pastikan peserta telah menyelesaikan tes sebelum mencetak laporan.");
    } else {
      if (unansweredCount > 0) {
        catatan.push(`Terdapat ${unansweredCount} dari ${totalQuestions} butir soal yang tidak terjawab (tingkat penyelesaian ${completionRate}%). Soal kosong dihitung bernilai 0 dan dapat menurunkan skor CTI aktual.`);
        status = unansweredCount >= 10 ? "Valid dengan Catatan Serius" : "Valid dengan Catatan";
        levelBadge = unansweredCount >= 10 ? "warning" : "caution";
      }
      if (monotonousDimensions >= 2 || singleOptionDominancePct >= 80) {
        catatan.push(`Terdeteksi kecenderungan pola jawaban monoton pada ${monotonousDimensions} sub-tes (dominasi satu pilihan mencapai ${singleOptionDominancePct}%). Disarankan melakukan konfirmasi singkat terkait fokus, kelelahan, atau pemahaman instruksi peserta.`);
        status = "Perlu Verifikasi Pola Jawaban";
        levelBadge = "warning";
      }
      if (catatan.length === 0) {
        catatan.push(`Seluruh ${answeredCount} butir soal diselesaikan dengan variasi respons yang wajar tanpa indikasi pola jawaban acak/monoton ekstrem. Data hasil asesmen layak diinterpretasikan secara penuh.`);
      }
    }

    return {
      status: status,
      levelBadge: levelBadge,
      answeredCount: answeredCount,
      unansweredCount: unansweredCount,
      completionRate: completionRate,
      monotonousDimensions: monotonousDimensions,
      catatan: catatan
    };
  },

  /**
   * Menghitung Skor Mentah (RS), Critical Thinking Index (CTI %), T-Score, Persentil,
   * 5 Sub-Kompetensi Dinamis, RED Model, Cognitive Archetype, Risk Radar, Cut-Off Gap,
   * Cognitive Gym 30 Hari, dan Panduan Wawancara HR.
   * @param {object} answers - Objek jawaban { questionId: selectedValue }
   * @param {object} soalData - Master data dari soal.json (KS8)
   * @param {object} rubrikData - Master data dari rubrik.json (KS8)
   */
  evaluate(answers, soalData, rubrikData) {
    const rubrik = rubrikData || {};
    const stats = rubrik.norma_statistik || {};
    const meanRS = typeof stats.mean_rs === "number" ? stats.mean_rs : 30;
    const sdRS = typeof stats.sd_rs === "number" ? stats.sd_rs : 7;
    const cutOffStrategis = typeof stats.cut_off_strategis === "number" ? stats.cut_off_strategis : 72;
    const cutOffOperasional = typeof stats.cut_off_operasional === "number" ? stats.cut_off_operasional : 56;
    const defaultTotal = typeof stats.total_soal_default === "number" ? stats.total_soal_default : 50;

    const dimensionOrder = [
      "Inference",
      "Recognition of Assumptions",
      "Deduction",
      "Interpretation",
      "Evaluation of Arguments"
    ];

    const rawScores = {};
    const itemCounts = {};
    dimensionOrder.forEach(dim => {
      rawScores[dim] = 0;
      itemCounts[dim] = 0;
    });

    let grandRawScore = 0;
    const totalQuestions = (soalData && Array.isArray(soalData.questions) && soalData.questions.length > 0)
      ? soalData.questions.length
      : defaultTotal;

    const safeAnswers = answers || {};

    // 1. Skoring Dikotomus (Benar = 1, Salah = 0)
    if (soalData && Array.isArray(soalData.questions)) {
      soalData.questions.forEach(q => {
        const rawUserVal = safeAnswers[q.id];
        const hasVal = rawUserVal !== undefined && rawUserVal !== null && String(rawUserVal).trim() !== "";
        const userAns = hasVal ? Number(rawUserVal) : NaN;
        const keyAns = Number(q.kunci_jawaban);
        const isCorrect = !Number.isNaN(userAns) && userAns === keyAns;

        if (rawScores[q.kategori] !== undefined) {
          itemCounts[q.kategori] += 1;
          if (isCorrect) {
            rawScores[q.kategori] += 1;
            grandRawScore += 1;
          }
        }
      });
    }

    // 2. Hitung Critical Thinking Index (CTI %), Z-Score, T-Score & Persentil Populasi
    const cti = Math.round((grandRawScore / totalQuestions) * 100);
    const safeCTI = Math.max(0, Math.min(100, cti));

    // Sesuaikan skala RS jika jumlah soal bukan 50 agar tetap proporsional ke norma Mean=30, SD=7
    const normalizedRS = totalQuestions !== defaultTotal
      ? (grandRawScore / totalQuestions) * defaultTotal
      : grandRawScore;

    const zScore = (normalizedRS - meanRS) / sdRS;
    const tScore = Math.round(50 + 10 * zScore);
    const percentile = this._zToPercentile(zScore);
    const topPct = Math.max(1, 100 - percentile);
    const percentileLabel = `Persentil ke-${percentile} (Melampaui ${percentile}% kelompok norma pembanding)`;
    const topBandLabel = percentile >= 50 ? `Top ${topPct}% Populasi Norma` : `Persentil ke-${percentile} Populasi Norma`;

    // 3. Pemeriksaan Validitas Pengerjaan
    const validitasPengerjaan = this._checkAnswerValidity(safeAnswers, soalData, totalQuestions);

    // 4. Kalkulasi Performa & Narasi Dinamis per Dimensi Sub-Tes
    const dimensionRows = [];
    const dimensionDetails = [];
    const dimensionScoresMap = {};
    const dimRubrik = rubrik.rubrik_deskripsi_dimensi || {};

    dimensionOrder.forEach(kategori => {
      const rs = rawScores[kategori] || 0;
      const totalDimItems = itemCounts[kategori] || Math.round(totalQuestions / 5);
      const accuracyPct = totalDimItems > 0 ? Math.round((rs / totalDimItems) * 100) : 0;
      dimensionScoresMap[kategori] = accuracyPct;

      const dimLevel = this._getDimLevelLabel(accuracyPct);
      const tierKey = this._getTierKey(accuracyPct);
      const gapToStrategic = accuracyPct - cutOffStrategis;

      const dimInfo = dimRubrik[kategori] || {};
      const levelBlock = (dimInfo.interpretasi_level && dimInfo.interpretasi_level[tierKey])
        ? dimInfo.interpretasi_level[tierKey]
        : {
            label_status: dimLevel,
            kondisi_aktual: dimInfo.deskripsi_umum || "-",
            manifestasi_perilaku: dimInfo.dampak_profesional || "-",
            strategi_peningkatan: dimInfo.rekomendasi_pengembangan || "-"
          };

      dimensionRows.push({
        dimensi: kategori,
        judul_dimensi: dimInfo.judul_dimensi || kategori,
        rs: rs,
        totalItems: totalDimItems,
        accuracy: accuracyPct,
        level: dimLevel,
        tierKey: tierKey,
        statusRingkas: levelBlock.label_status || dimLevel,
        gapToStrategic: gapToStrategic
      });

      dimensionDetails.push({
        kategori: kategori,
        judul_dimensi: dimInfo.judul_dimensi || kategori,
        pilar_red: dimInfo.pilar_red || "",
        rs: rs,
        totalItems: totalDimItems,
        accuracy: accuracyPct,
        level: dimLevel,
        tierKey: tierKey,
        label_status: levelBlock.label_status || dimLevel,
        gapToStrategic: gapToStrategic,
        deskripsi_umum: dimInfo.deskripsi_umum || "-",
        dampak_profesional: dimInfo.dampak_profesional || "-",
        rekomendasi_pengembangan: dimInfo.rekomendasi_pengembangan || "-",
        kondisi_aktual: levelBlock.kondisi_aktual || "-",
        manifestasi_perilaku: levelBlock.manifestasi_perilaku || "-",
        strategi_peningkatan: levelBlock.strategi_peningkatan || "-",
        aset_kognitif_ringkas: dimInfo.aset_kognitif_ringkas || "-",
        celah_kognitif_ringkas: dimInfo.celah_kognitif_ringkas || "-",
        audit_bias_kognitif: dimInfo.audit_bias_kognitif || null,
        latihan_kognitif_30_hari: dimInfo.latihan_kognitif_30_hari || null,
        panduan_wawancara_hr: dimInfo.panduan_wawancara_hr || null
      });
    });

    // 5. Pencocokan Norma & Kategorisasi Global CTI
    const normaList = Array.isArray(rubrik.norma_kategorisasi_global) ? rubrik.norma_kategorisasi_global : [];
    let matchedNorm = normaList.find(n =>
      typeof n.min_cti === "number" && typeof n.max_cti === "number" &&
      safeCTI >= n.min_cti && safeCTI <= n.max_cti
    );

    if (!matchedNorm) {
      if (safeCTI >= 86) matchedNorm = normaList.find(n => n.rentang_cti === "86% - 100%");
      else if (safeCTI >= 72) matchedNorm = normaList.find(n => n.rentang_cti === "72% - 85%");
      else if (safeCTI >= 56) matchedNorm = normaList.find(n => n.rentang_cti === "56% - 71%");
      else if (safeCTI >= 40) matchedNorm = normaList.find(n => n.rentang_cti === "40% - 55%");
      else matchedNorm = normaList.find(n => n.rentang_cti === "0% - 39%");
    }

    if (!matchedNorm) {
      matchedNorm = {
        kategori_kognitif: "Sedang (Average)",
        label_status: "OPERATIONAL SPECIALIST FIT",
        deskripsi_profil: "Mampu melakukan penalaran logis standar dan mengikuti SOP dengan akurat.",
        rekomendasi_rekrutmen: "DIPERTIMBANGKAN DENGAN CATATAN (CONDITIONAL).",
        ringkasan_eksekutif_personal: "-",
        dinamika_kerja: { lingkungan_terstruktur_sop: "-", lingkungan_ambigu_vuca: "-" },
        kesesuaian_karier_dan_studi: {
          klaster_peran_cocok: [],
          peran_butuh_pendampingan: "-",
          rumpun_studi_akademik: "-",
          strategi_ujian_seleksi: "-"
        },
        gaya_supervisi_dan_bimbingan: "-"
      };
    }

    // 6. Analisis Keseimbangan Profil (Spread Antar-Dimensi)
    const allAccuracies = dimensionDetails.map(d => d.accuracy);
    const maxDimAcc = Math.max(...allAccuracies);
    const minDimAcc = Math.min(...allAccuracies);
    const spread = maxDimAcc - minDimAcc;

    let balanceKey = "moderat";
    if (spread <= 20) balanceKey = "seimbang";
    else if (spread >= 40) balanceKey = "timpang";

    const balanceRubrik = (rubrik.profil_keseimbangan && rubrik.profil_keseimbangan[balanceKey])
      ? rubrik.profil_keseimbangan[balanceKey]
      : { label: "Profil Kognitif Adaptif", rentang_selisih: `Selisih ${spread}%`, narasi: "-" };

    const profilKeseimbangan = {
      key: balanceKey,
      spread: spread,
      maxAccuracy: maxDimAcc,
      minAccuracy: minDimAcc,
      label: balanceRubrik.label,
      rentang_selisih: balanceRubrik.rentang_selisih,
      narasi: balanceRubrik.narasi
    };

    // 7. Sintesis 3 Pilar RED Model (Watson-Glaser Modern)
    const rScore = dimensionScoresMap["Recognition of Assumptions"] || 0;
    const eScore = dimensionScoresMap["Evaluation of Arguments"] || 0;
    const dScore = Math.round(
      ((dimensionScoresMap["Inference"] || 0) +
       (dimensionScoresMap["Deduction"] || 0) +
       (dimensionScoresMap["Interpretation"] || 0)) / 3
    );

    const redRubrik = rubrik.model_red_rubrik || {};
    const buildRedPillar = (key, score, members) => {
      const info = redRubrik[key] || {};
      const tier = this._getTierKey(score);
      return {
        key: key,
        judul: info.judul || key,
        deskripsi: info.deskripsi || "-",
        score: score,
        level: this._getDimLevelLabel(score),
        tierKey: tier,
        members: members,
        interpretasi: (info.level && info.level[tier]) ? info.level[tier] : "-"
      };
    };

    const redModel = {
      pillars: [
        buildRedPillar("Recognize_Assumptions", rScore, ["Recognition of Assumptions"]),
        buildRedPillar("Evaluate_Arguments", eScore, ["Evaluation of Arguments"]),
        buildRedPillar("Draw_Conclusions", dScore, ["Inference", "Deduction", "Interpretation"])
      ],
      scores: { R: rScore, E: eScore, D: dScore },
      alurBerpikirNarasi: this._buildRedFlowNarrative(rScore, eScore, dScore)
    };

    // 8. Penentuan Cognitive Archetype
    const archetypeKey = this._resolveArchetypeKey(safeCTI, spread, redModel.scores, dimensionScoresMap);
    const archetypesMap = rubrik.cognitive_archetypes || {};
    const selectedArchetype = archetypesMap[archetypeKey] || {
      nama: "The Structured Executor",
      julukan_id: "Praktisi Operasional & Nalar Terpandu",
      tagline: "-",
      pola_berpikir: "-",
      keunggulan_alami: "-",
      lingkungan_optimal: "-",
      tantangan_utama: "-"
    };
    const cognitiveArchetype = Object.assign({ key: archetypeKey }, selectedArchetype);

    // 9. Peta Kekuatan Utama (Top 2) vs. Titik Buta (Bottom 2) & Interaksi Silang
    const sortedDesc = [...dimensionDetails].sort((a, b) => (b.accuracy - a.accuracy) || (b.rs - a.rs));
    const sortedAsc = [...dimensionDetails].sort((a, b) => (a.accuracy - b.accuracy) || (a.rs - b.rs));

    const topStrengths = sortedDesc.slice(0, 2);
    const criticalBlindSpots = sortedAsc.slice(0, 2);

    const primaryStrength = topStrengths[0];
    const primaryBlindSpot = criticalBlindSpots[0];
    const interactionKey = `${primaryStrength.kategori}__${primaryBlindSpot.kategori}`;
    const interaksiMap = rubrik.pola_interaksi_khusus || {};

    let interaksiNarasi = "";
    if (spread <= 10 && safeCTI >= 72) {
      interaksiNarasi = `Seluruh sub-kompetensi penalaran Anda berada pada level tinggi yang merata (selisih hanya ${spread}%). Kekuatan pada ${primaryStrength.judul_dimensi} (${primaryStrength.accuracy}%) berjalan selaras dengan area lainnya tanpa celah titik buta yang membahayakan.`;
    } else if (spread <= 10 && safeCTI < 56) {
      interaksiNarasi = `Skor di kelima sub-kompetensi relatif seragam pada level pengembangan (selisih ${spread}%). Penguatan disarankan dimulai secara bertahap dari ${primaryBlindSpot.judul_dimensi} (${primaryBlindSpot.accuracy}%) sebagai pondasi sebelum melatih dimensi lainnya.`;
    } else if (interaksiMap[interactionKey]) {
      interaksiNarasi = interaksiMap[interactionKey];
    } else {
      interaksiNarasi = `Keunggulan utama Anda terletak pada ${primaryStrength.judul_dimensi} (${primaryStrength.accuracy}%), sementara titik paling rawan berada pada ${primaryBlindSpot.judul_dimensi} (${primaryBlindSpot.accuracy}%). Dengan selisih ${spread}%, pastikan ketajaman di area terkuat Anda tidak tertahan oleh celah analisis di area terlemah saat mengambil keputusan penting.`;
    }

    const strengthsAndBlindSpots = {
      topStrengths: topStrengths,
      criticalBlindSpots: criticalBlindSpots,
      interaksiNarasi: interaksiNarasi
    };

    // 10. Audit Kerentanan Bias Kognitif (Cognitive Risk Radar - 2 Prioritas Terbawah)
    const cognitiveRiskRadar = criticalBlindSpots.map((dim, idx) => {
      let tingkatRisiko = "Rendah (Waspada Proaktif)";
      let risikoBadge = "low";
      if (dim.accuracy < 55) {
        tingkatRisiko = "Risiko Tinggi (Prioritas Koreksi)";
        risikoBadge = "high";
      } else if (dim.accuracy < 70) {
        tingkatRisiko = "Risiko Sedang (Perlu Kalibrasi)";
        risikoBadge = "medium";
      }

      const biasInfo = dim.audit_bias_kognitif || {
        nama_bias: "Bias Penalaran Umum",
        penjelasan_risiko: "-",
        skenario_blunder_kerja: "-",
        skenario_blunder_akademik: "-",
        penangkal_cepat: "-"
      };

      return {
        prioritas: idx + 1,
        dimensi: dim.kategori,
        judul_dimensi: dim.judul_dimensi,
        accuracy: dim.accuracy,
        level: dim.level,
        tingkatRisiko: tingkatRisiko,
        risikoBadge: risikoBadge,
        nama_bias: biasInfo.nama_bias,
        penjelasan_risiko: biasInfo.penjelasan_risiko,
        skenario_blunder_kerja: biasInfo.skenario_blunder_kerja,
        skenario_blunder_akademik: biasInfo.skenario_blunder_akademik,
        penangkal_cepat: biasInfo.penangkal_cepat
      };
    });

    // 11. Penilaian Kelayakan Cut-Off Jabatan & Analisis Gap
    const isManagerialFit = safeCTI >= cutOffStrategis;
    const isOperationalFit = safeCTI >= cutOffOperasional;
    const protokol = rubrik.protokol_aplikasi_organisasional || {};

    const buildCutOffDetail = (passed, thresholdPct, protoObj, fallbackPos) => {
      const minCorrect = Math.ceil((thresholdPct / 100) * totalQuestions);
      const gapPct = safeCTI - thresholdPct;
      const gapQuestions = grandRawScore - minCorrect;
      const gapLabel = passed
        ? (gapPct === 0
            ? `Tepat di ambang batas (${grandRawScore}/${minCorrect} benar minimum)`
            : `Surplus +${gapPct}% (+${Math.max(0, gapQuestions)} jawaban benar di atas ambang batas)`)
        : `Kurang ${Math.abs(gapPct)}% (butuh +${Math.max(1, Math.abs(gapQuestions))} jawaban benar lagi)`;

      return {
        passed: passed,
        thresholdPct: thresholdPct,
        minCorrectNeeded: minCorrect,
        gapPct: gapPct,
        gapQuestions: gapQuestions,
        gapLabel: gapLabel,
        posisi: (protoObj && protoObj.posisi) || fallbackPos,
        tindakan: passed
          ? ((protoObj && (protoObj.tindakan_lulus || protoObj.tindakan)) || "Memenuhi ambang batas kelayakan.")
          : ((protoObj && protoObj.tindakan_belum) || "Belum memenuhi ambang batas kelayakan.")
      };
    };

    const cutOffAnalysis = {
      strategis: buildCutOffDetail(
        isManagerialFit,
        cutOffStrategis,
        protokol.cut_off_strategis,
        "Manajerial Strategis / Analis Senior / C-Level / Riset Lanjut"
      ),
      operasional: buildCutOffDetail(
        isOperationalFit,
        cutOffOperasional,
        protokol.cut_off_operasional,
        "Staf Operasional / Spesialis Eksekusi / Analis Junior / Kesiapan Akademik Dasar"
      )
    };

    // 12. Playbook Tindak Lanjut Dual-Track (Cognitive Gym 30 Hari & Panduan HR/Pendamping)
    const focus1 = criticalBlindSpots[0];
    const focus2 = criticalBlindSpots[1] || criticalBlindSpots[0];
    const gym1 = focus1.latihan_kognitif_30_hari || { mental_model: "-", fokus_latihan: "-", tugas_mingguan: ["-", "-"] };
    const gym2 = focus2.latihan_kognitif_30_hari || { mental_model: "-", fokus_latihan: "-", tugas_mingguan: ["-", "-"] };

    const cognitiveGym30Hari = {
      dimensiFokusUtama: [focus1.judul_dimensi, focus2.judul_dimensi],
      mentalModels: [
        { dimensi: focus1.kategori, model: gym1.mental_model, fokus: gym1.fokus_latihan },
        { dimensi: focus2.kategori, model: gym2.mental_model, fokus: gym2.fokus_latihan }
      ],
      jadwalMingguan: [
        {
          minggu: "Minggu 1",
          tema: `Fondasi ${focus1.kategori} (${gym1.mental_model})`,
          targetDimensi: focus1.judul_dimensi,
          aktivitas: (gym1.tugas_mingguan && gym1.tugas_mingguan[0]) || focus1.strategi_peningkatan
        },
        {
          minggu: "Minggu 2",
          tema: `Aplikasi Nyata ${focus1.kategori}`,
          targetDimensi: focus1.judul_dimensi,
          aktivitas: (gym1.tugas_mingguan && gym1.tugas_mingguan[1]) || focus1.rekomendasi_pengembangan
        },
        {
          minggu: "Minggu 3",
          tema: `Penguatan ${focus2.kategori} (${gym2.mental_model})`,
          targetDimensi: focus2.judul_dimensi,
          aktivitas: (gym2.tugas_mingguan && gym2.tugas_mingguan[0]) || focus2.strategi_peningkatan
        },
        {
          minggu: "Minggu 4",
          tema: `Integrasi & Uji Mandiri ${focus2.kategori}`,
          targetDimensi: focus2.judul_dimensi,
          aktivitas: `${(gym2.tugas_mingguan && gym2.tugas_mingguan[1]) || focus2.rekomendasi_pengembangan} Akhiri pekan ke-4 dengan meninjau ulang 3 keputusan besar yang Anda buat selama sebulan terakhir.`
        }
      ]
    };

    // 3 Pertanyaan Wawancara Berbasis Celah (diambil dari 3 dimensi dengan skor terendah)
    const pertanyaanWawancara = sortedAsc.slice(0, 3).map((dim, idx) => {
      const hr = dim.panduan_wawancara_hr || {
        pertanyaan_probing: "-",
        green_flag: "-",
        red_flag: "-"
      };
      return {
        nomor: idx + 1,
        dimensi: dim.kategori,
        judul_dimensi: dim.judul_dimensi,
        accuracy: dim.accuracy,
        level: dim.level,
        pertanyaan_probing: hr.pertanyaan_probing,
        green_flag: hr.green_flag,
        red_flag: hr.red_flag
      };
    });

    const playbook = {
      cognitiveGym30Hari: cognitiveGym30Hari,
      panduanHRdanPendamping: {
        pertanyaanWawancara: pertanyaanWawancara,
        gayaSupervisi: matchedNorm.gaya_supervisi_dan_bimbingan || "-"
      }
    };

    // 13. Metadata Laporan & Pengesahan
    const now = new Date();
    const pad2 = n => String(n).padStart(2, "0");
    const tanggalLaporan = `${pad2(now.getDate())}/${pad2(now.getMonth() + 1)}/${now.getFullYear()} ${pad2(now.getHours())}:${pad2(now.getMinutes())} WIB`;
    const serialLaporan = `APACA-KS8-${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}-${String(grandRawScore).padStart(2, "0")}${String(safeCTI).padStart(2, "0")}`;

    const psikolog = rubrik.psikolog_penanggung_jawab || {
      nama: "Tim Asesmen APACA",
      sipp: "-"
    };

    return {
      // Field Backward-Compatible (Tetap Dipertahankan)
      isInvalid: false,
      grandRawScore: grandRawScore,
      totalQuestions: totalQuestions,
      cti: safeCTI,
      tScore: tScore,
      globalNorm: matchedNorm,
      isManagerialFit: isManagerialFit,
      isOperationalFit: isOperationalFit,
      rawScores: rawScores,
      dimensionScoresMap: dimensionScoresMap,
      dimensionRows: dimensionRows,
      dimensionDetails: dimensionDetails,

      // Field Diagnostik Mendalam Baru (Comprehensive Cognitive Profiler)
      zScore: Number(zScore.toFixed(2)),
      percentile: percentile,
      topPct: topPct,
      percentileLabel: percentileLabel,
      topBandLabel: topBandLabel,
      validitasPengerjaan: validitasPengerjaan,
      profilKeseimbangan: profilKeseimbangan,
      redModel: redModel,
      cognitiveArchetype: cognitiveArchetype,
      strengthsAndBlindSpots: strengthsAndBlindSpots,
      cognitiveRiskRadar: cognitiveRiskRadar,
      cutOffAnalysis: cutOffAnalysis,
      playbook: playbook,
      metadata: {
        kode_tes: rubrik.kode_tes || "KS8",
        nama_tes: rubrik.nama_tes || "APACA Watson Critical Thinking & Analytical Logic Test (WCTL)",
        informasi_kognitif: rubrik.informasi_kognitif || "",
        catatan_etika_psikometri: rubrik.catatan_etika_psikometri || "",
        psikolog_nama: psikolog.nama || "Tim Asesmen APACA",
        psikolog_sipp: psikolog.sipp || "-",
        tanggal_laporan: tanggalLaporan,
        nomor_seri: serialLaporan
      }
    };
  },

  /**
   * Menyusun Payload dan Mengirimkan Hasil Rekap ke Google Sheets via GAS
   * (Kontrak payload dipertahankan 100% kompatibel dengan Spreadsheet existing)
   */
  async sendRekapToGAS(answers, userSession, evaluationResult) {
    if (evaluationResult.isInvalid) return;

    const dimItems = evaluationResult.dimensionRows || [];
    const skorMentahStr = Object.entries(evaluationResult.rawScores)
      .map(([kat, val]) => {
        const row = dimItems.find(d => d.dimensi === kat);
        const totalDim = row ? row.totalItems : 10;
        return `${kat}: ${val}/${totalDim}`;
      })
      .join(", ");

    const akurasiDimensiStr = Object.entries(evaluationResult.dimensionScoresMap)
      .map(([kat, val]) => `${kat}: ${val}%`)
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
      kode_akses: userSession.kode_akses || "-",
      nama_lengkap: userSession.nama_lengkap || "-",
      asal_instansi: userSession.asal_instansi || "Perusahaan Korporat",
      daerah: `${userSession.asal_kabupaten || ''}, ${userSession.asal_provinsi || ''}`.replace(/^,\s*|\s*,\s*$/g, '') || "Umum",
      kode_modul: "KS8",
      skor_mentah: `RS Total: ${evaluationResult.grandRawScore}/${evaluationResult.totalQuestions} | (${skorMentahStr})`,
      standard_score: `CTI: ${evaluationResult.cti}% | T-Score: ${evaluationResult.tScore} | P${evaluationResult.percentile} | (${akurasiDimensiStr})`,
      kategori_hasil: `${evaluationResult.globalNorm.label_status} - ${evaluationResult.globalNorm.kategori_kognitif}`,
      raw_answers: JSON.stringify(answers)
    };

    try {
      fetch(REKAP_GAS_ENDPOINT, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      console.log("Sistem Rekap KS8: Data pengerjaan WCTL berhasil terkirim ke Spreadsheet.");
    } catch (error) {
      console.error("Sistem Rekap Error KS8:", error);
    }
  }
};
