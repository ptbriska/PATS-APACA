/* ==========================================================================
   PATS PORTAL - SCORING ENGINE KS16: APACA Academic Stress & Burnout Inventory (AASBI)
   Modul Penilaian Psikometrik, Sintesis Diagnostik & Automated Rekap System
   Versi: 2.0-Premium (Sinkron dengan rubrik.json v2.0-Premium)
   ========================================================================== */

const REKAP_GAS_ENDPOINT = "https://script.google.com/macros/s/AKfycbxMq4NjUbe0YCiYRrMXG4TvztEi8B7xpc04Te3JNNV7BBnQSCMFD1CgB0lRBUFDINWY/exec";

const KS16_Scoring = {
  /**
   * Label skala Likert standar KS16
   */
  LIKERT_LABELS: {
    1: "Sangat Tidak Sesuai (STS)",
    2: "Tidak Sesuai (TS)",
    3: "Sesuai (S)",
    4: "Sangat Sesuai (SS)"
  },

  /**
   * Urutan prioritas klinis sebagai tie-breaker jika ada dua dimensi dengan skor persis sama
   */
  CLINICAL_PRIORITY: [
    "Burnout (Cynicism)",
    "Emotional Exhaustion",
    "Academic Anxiety",
    "Pressure Source"
  ],

  /**
   * Mengevaluasi jawaban KS16 secara menyeluruh:
   * - Validasi & Konsistensi Respon
   * - Skor Mentah (RS), Indeks Global (%), Norma, Fase Burnout, & Peringatan 2 Lapis
   * - Skor & Bedah Mendalam 4 Dimensi Utama
   * - Tipologi Profil Stres (6 Pola Kombinasi)
   * - Pemicu Utama (Primary Stressor) vs Faktor Protektif (Recovery Anchor)
   * - Analisa Arah Tekanan (Internal vs Eksternal)
   * - Top Personal Triggers (Sorotan Sinyal Jawaban Spesifik)
   * - Matriks Dampak Akademik 4 Area
   * - Ringkasan Eksekutif Dinamis, Panduan 3 Pihak, Toolkit Micro-Interventions, & Roadmap 14 Hari
   */
  evaluate(answers = {}, soalData = {}, rubrikData = {}, userSession = null) {
    const safeAnswers = answers || {};
    const questions = (soalData && Array.isArray(soalData.questions)) ? soalData.questions : [];
    const totalQuestions = questions.length || 40;

    // -----------------------------------------------------------------------
    // 1. VALIDASI & ANALISA KUALITAS RESPON
    // -----------------------------------------------------------------------
    const answerValues = Object.values(safeAnswers)
      .map(v => Number(v))
      .filter(v => !Number.isNaN(v) && v >= 1 && v <= 4);

    const totalAnswered = answerValues.length;
    const uniqueAnswers = new Set(answerValues);
    const validityMap = (rubrikData && rubrikData.indikator_validitas) ? rubrikData.indikator_validitas : {};

    // Deteksi Careless Responding (jawaban seragam di semua butir)
    if (totalAnswered >= totalQuestions && uniqueAnswers.size === 1) {
      const invalidMeta = validityMap.invalid_careless || {
        status: "INVALID (CARELESS RESPONDING)",
        badge_class: "valid-error",
        deskripsi: "Terdeteksi pola jawaban seragam pada seluruh butir pernyataan."
      };
      return {
        isInvalid: true,
        validity: {
          key: "invalid_careless",
          ...invalidMeta,
          totalAnswered,
          totalQuestions,
          uniqueOptionsUsed: uniqueAnswers.size
        },
        message: `Flag: INVALID - CARELESS RESPONDING (Jawaban terdeteksi seragam pada seluruh ${totalQuestions} butir soal).`
      };
    }

    // -----------------------------------------------------------------------
    // 2. AKUMULASI SKOR FAVORABLE / UNFAVORABLE & REKAM SINYAL ITEM
    // -----------------------------------------------------------------------
    const dimensionRaw = {
      "Academic Anxiety": 0,
      "Emotional Exhaustion": 0,
      "Burnout (Cynicism)": 0,
      "Pressure Source": 0
    };

    const dimensionItemCount = {
      "Academic Anxiety": 0,
      "Emotional Exhaustion": 0,
      "Burnout (Cynicism)": 0,
      "Pressure Source": 0
    };

    let totalRawScore = 0;
    let favSum = 0, favCount = 0;
    let unfavSum = 0, unfavCount = 0;
    let extremeCount = 0;
    const scoredItems = [];

    questions.forEach((q, idx) => {
      const rawVal = Number(safeAnswers[q.id]);
      const userVal = (!Number.isNaN(rawVal) && rawVal >= 1 && rawVal <= 4) ? rawVal : 1;
      const isFavorable = Boolean(q.is_favorable);
      const dimName = q.dimensi;

      // Favorable: STS=1, TS=2, S=3, SS=4
      // Unfavorable: STS=4, TS=3, S=2, SS=1
      const itemScore = isFavorable ? userVal : (5 - userVal);

      if (userVal === 1 || userVal === 4) {
        extremeCount++;
      }

      if (isFavorable) {
        favSum += itemScore;
        favCount++;
      } else {
        unfavSum += itemScore;
        unfavCount++;
      }

      if (dimensionRaw[dimName] !== undefined) {
        dimensionRaw[dimName] += itemScore;
        dimensionItemCount[dimName] += 1;
      }
      totalRawScore += itemScore;

      // Ekstrak teks pernyataan secara aman (kompatibel berbagai nama field soal.json)
      const itemText = q.pertanyaan || q.teks || q.text || q.soal || q.pernyataan || q.statement || "";

      scoredItems.push({
        id: q.id || (idx + 1),
        dimensi: dimName,
        isFavorable,
        rawAnswer: userVal,
        responseLabel: this.LIKERT_LABELS[userVal] || String(userVal),
        stressScore: itemScore,
        text: typeof itemText === "string" ? itemText.trim() : ""
      });
    });

    // Penentuan Status Konsistensi Respon (valid_konsisten vs valid_perhatian)
    const extremeRatio = totalQuestions > 0 ? (extremeCount / totalQuestions) : 0;
    const favMean = favCount > 0 ? (favSum / favCount) : 0;
    const unfavMean = unfavCount > 0 ? (unfavSum / unfavCount) : 0;
    const consistencyDiff = (favCount > 0 && unfavCount > 0) ? Math.abs(favMean - unfavMean) : 0;

    const needsValidityAttention = (
      totalAnswered < totalQuestions ||
      extremeRatio >= 0.85 ||
      consistencyDiff >= 1.5
    );

    const validityKey = needsValidityAttention ? "valid_perhatian" : "valid_konsisten";
    const validityMeta = validityMap[validityKey] || {
      status: needsValidityAttention ? "VALID DENGAN CATATAN" : "VALID & KONSISTEN",
      badge_class: needsValidityAttention ? "valid-warn" : "valid-good",
      deskripsi: "-"
    };

    const validity = {
      key: validityKey,
      ...validityMeta,
      totalAnswered,
      totalQuestions,
      uniqueOptionsUsed: uniqueAnswers.size,
      extremePercentage: Math.round(extremeRatio * 100),
      consistencyDiff: Number(consistencyDiff.toFixed(2))
    };

    // -----------------------------------------------------------------------
    // 3. HITUNG INDEKS STRES GLOBAL (%) & KATEGORISASI NORMA
    //    Standar 40 item -> RS: 40 - 160 (Range = 120)
    // -----------------------------------------------------------------------
    const minGlobalRS = totalQuestions;
    const globalRange = totalQuestions * 3;
    const globalStressIndex = globalRange > 0
      ? Math.round(((totalRawScore - minGlobalRS) / globalRange) * 100)
      : 0;
    const safeGlobalIndex = Math.max(0, Math.min(100, globalStressIndex));

    const globalLevelKey = this._resolveGlobalLevelKey(safeGlobalIndex);
    const globalNorms = (rubrikData && Array.isArray(rubrikData.norma_kategorisasi_global))
      ? rubrikData.norma_kategorisasi_global
      : [];

    let matchedGlobalNorm = globalNorms.find(n => n.level_key === globalLevelKey);
    if (!matchedGlobalNorm) {
      // Fallback kompatibilitas menggunakan rentang_skor_persen
      const targetRange = globalLevelKey === "severe" ? "76% - 100%" :
                          globalLevelKey === "moderate" ? "51% - 75%" :
                          globalLevelKey === "mild" ? "26% - 50%" : "0% - 25%";
      matchedGlobalNorm = globalNorms.find(n => n.rentang_skor_persen === targetRange) || {
        level_key: globalLevelKey,
        rentang_skor_persen: targetRange,
        t_score: "-",
        kategori: "Stres Sedang",
        label_status: "STRES SEDANG",
        fase_burnout: 3,
        nama_fase: "Fase Penumpukan Kronis",
        is_red_flag: safeGlobalIndex > 75,
        deskripsi_kondisi: "-",
        dampak_akademik: "-",
        tindakan_lanjutan: "-",
        proyeksi_jika_dibiarkan: "-",
        proyeksi_jika_ditangani: "-"
      };
    }

    const isRedFlag = safeGlobalIndex > 75;

    // -----------------------------------------------------------------------
    // 4. HITUNG 4 DIMENSI UTAMA & NARASI MENDALAM
    //    Standar 10 item/dimensi -> RS: 10 - 40 (Range = 30)
    // -----------------------------------------------------------------------
    const dimensionScores = {};
    const dimensionRows = [];
    const rubrikDim = (rubrikData && rubrikData.rubrik_dimensi_utama) ? rubrikData.rubrik_dimensi_utama : {};

    for (const [dimKey, rs] of Object.entries(dimensionRaw)) {
      const itemCount = dimensionItemCount[dimKey] || 10;
      const dimRange = itemCount * 3;
      const pct = dimRange > 0 ? Math.round(((rs - itemCount) / dimRange) * 100) : 0;
      const safePct = Math.max(0, Math.min(100, pct));
      dimensionScores[dimKey] = safePct;

      const levelKey = safePct >= 61 ? "Tinggi (61% - 100%)" :
                       safePct >= 41 ? "Sedang (41% - 60%)" : "Rendah (0% - 40%)";

      const dimInfo = rubrikDim[dimKey] || {};
      const dimAnalisis = (dimInfo.analisis_tingkat_skor && dimInfo.analisis_tingkat_skor[levelKey])
        ? dimInfo.analisis_tingkat_skor[levelKey]
        : {};

      dimensionRows.push({
        dimensi: dimKey,
        judul_dimensi: dimInfo.judul_dimensi || dimKey,
        deskripsi: dimInfo.deskripsi || "-",
        rs: rs,
        maxRs: itemCount * 4,
        percentage: safePct,
        level: levelKey.split(" ")[0], // "Tinggi" | "Sedang" | "Rendah"
        levelKey: levelKey,
        isLocalizedRisk: safePct >= 75,
        kondisi: dimAnalisis.kondisi || "-",
        interpretasi: dimAnalisis.interpretasi || "-",
        tanda_keseharian: Array.isArray(dimAnalisis.tanda_keseharian) ? dimAnalisis.tanda_keseharian : [],
        dampak_jangka_menengah: dimAnalisis.dampak_jangka_menengah || "-",
        saran_pengembangan: dimAnalisis.saran_pengembangan || "-",
        langkah_praktis: Array.isArray(dimAnalisis.langkah_praktis) ? dimAnalisis.langkah_praktis : []
      });
    }

    // -----------------------------------------------------------------------
    // 5. PERINGATAN DINI LAPIS KEDUA (LOCALIZED HIGH RISK >= 75%)
    // -----------------------------------------------------------------------
    const localizedAlerts = dimensionRows
      .filter(row => row.percentage >= 75)
      .sort((a, b) => b.percentage - a.percentage);

    const hasLocalizedWarning = !isRedFlag && localizedAlerts.length > 0;
    const protokolRedFlag = (rubrikData && rubrikData.protokol_red_flag_krisis) ? rubrikData.protokol_red_flag_krisis : {};

    // -----------------------------------------------------------------------
    // 6. PEMICU UTAMA (PRIMARY STRESSOR) VS FAKTOR PROTEKTIF (RECOVERY ANCHOR)
    // -----------------------------------------------------------------------
    const sortedByRiskDesc = [...dimensionRows].sort((a, b) => {
      if (b.percentage !== a.percentage) return b.percentage - a.percentage;
      return this.CLINICAL_PRIORITY.indexOf(a.dimensi) - this.CLINICAL_PRIORITY.indexOf(b.dimensi);
    });

    const primaryStressor = sortedByRiskDesc[0];
    const secondaryStressor = sortedByRiskDesc[1];
    const lowestDim = sortedByRiskDesc[sortedByRiskDesc.length - 1];

    const protectiveMap = (rubrikData && rubrikData.narasi_faktor_protektif) ? rubrikData.narasi_faktor_protektif : {};
    const protectiveNarrative = protectiveMap[lowestDim.dimensi] || {
      label_kekuatan: lowestDim.judul_dimensi,
      penjelasan: "Area ini merupakan aspek yang relatif paling stabil dibanding dimensi lainnya."
    };

    const protectiveFactor = {
      ...lowestDim,
      label_kekuatan: protectiveNarrative.label_kekuatan,
      penjelasan_kekuatan: protectiveNarrative.penjelasan
    };

    // -----------------------------------------------------------------------
    // 7. KLASIFIKASI TIPOLOGI PROFIL STRES (6 POLA KOMBINASI)
    // -----------------------------------------------------------------------
    const tipologiKey = this._classifyTypology(safeGlobalIndex, dimensionScores, primaryStressor.dimensi);
    const tipologiMap = (rubrikData && rubrikData.tipologi_profil_stres) ? rubrikData.tipologi_profil_stres : {};
    const tipologi = {
      key: tipologiKey,
      ...(tipologiMap[tipologiKey] || {
        kode_tipe: "T5",
        nama_tipe: "Beban Multi-Arah",
        tagline: "-",
        dinamika_batin: "-",
        jebakan_pola_pikir: [],
        fokus_utama_penanganan: "-",
        pertanyaan_refleksi: []
      })
    };

    // -----------------------------------------------------------------------
    // 8. ANALISA ARAH TEKANAN: INTERNAL VS EKSTERNAL (DISCREPANCY ANALYSIS)
    // -----------------------------------------------------------------------
    const arahTekanan = this._analyzePressureDirection(dimensionScores, rubrikData);

    // -----------------------------------------------------------------------
    // 9. SOROTAN SINYAL SPESIFIK DARI JAWABAN (TOP PERSONAL TRIGGERS)
    // -----------------------------------------------------------------------
    const topPersonalTriggers = this._extractTopTriggers(scoredItems, safeGlobalIndex, rubrikDim);

    // -----------------------------------------------------------------------
    // 10. MATRIKS PREDIKSI DAMPAK AKADEMIK (4 AREA KESEHARIAN)
    // -----------------------------------------------------------------------
    const matriksDampak = this._buildAcademicImpactMatrix(dimensionScores, rubrikData);

    // -----------------------------------------------------------------------
    // 11. PANDUAN INTERVENSI DINAMIS, TOOLKIT MICRO-INTERVENTIONS & ROADMAP
    // -----------------------------------------------------------------------
    const kopingRoot = (rubrikData && rubrikData.panduan_intervensi_dan_koping) ? rubrikData.panduan_intervensi_dan_koping : {};
    const perLevelKoping = (kopingRoot.per_level_global && kopingRoot.per_level_global[globalLevelKey])
      ? kopingRoot.per_level_global[globalLevelKey]
      : null;

    const panduanIntervensi = perLevelKoping || {
      untuk_siswa: kopingRoot.untuk_siswa
        ? Object.entries(kopingRoot.untuk_siswa).map(([k, v]) => ({ judul: this._formatKeyTitle(k), isi: v }))
        : [],
      untuk_orang_tua: kopingRoot.untuk_orang_tua
        ? Object.entries(kopingRoot.untuk_orang_tua).map(([k, v]) => ({ judul: this._formatKeyTitle(k), isi: v }))
        : [],
      untuk_sekolah_dan_guru: kopingRoot.untuk_sekolah_dan_guru
        ? Object.entries(kopingRoot.untuk_sekolah_dan_guru).map(([k, v]) => ({ judul: this._formatKeyTitle(k), isi: v }))
        : []
    };

    const toolkitRoot = (rubrikData && rubrikData.toolkit_micro_interventions) ? rubrikData.toolkit_micro_interventions : {};
    const primaryTools = Array.isArray(toolkitRoot[primaryStressor.dimensi])
      ? toolkitRoot[primaryStressor.dimensi].map(t => ({ ...t, sumber_dimensi: primaryStressor.judul_dimensi }))
      : [];

    // Tambahkan 1 teknik pendukung dari dimensi tertinggi kedua jika skornya >= 51%
    const bonusTools = (secondaryStressor && secondaryStressor.percentage >= 51 && Array.isArray(toolkitRoot[secondaryStressor.dimensi]) && toolkitRoot[secondaryStressor.dimensi].length > 0)
      ? [{ ...toolkitRoot[secondaryStressor.dimensi][0], sumber_dimensi: secondaryStressor.judul_dimensi }]
      : [];

    const microInterventions = [...primaryTools, ...bonusTools];

    const roadmapRoot = (rubrikData && rubrikData.roadmap_pemulihan_14_hari) ? rubrikData.roadmap_pemulihan_14_hari : {};
    const roadmap14Hari = roadmapRoot[globalLevelKey] || roadmapRoot.moderate || null;

    const panduanKomunikasiOrtu = (rubrikData && Array.isArray(rubrikData.panduan_komunikasi_orang_tua))
      ? rubrikData.panduan_komunikasi_orang_tua
      : [];

    const panduanKonsultasi = (rubrikData && rubrikData.panduan_konsultasi_lanjutan)
      ? rubrikData.panduan_konsultasi_lanjutan
      : { tanda_perlu_profesional: [], poin_diskusi_konseling: [], pesan_penutup_psikolog: "" };

    const tahapanBurnoutMeter = (rubrikData && Array.isArray(rubrikData.tahapan_burnout_meter))
      ? rubrikData.tahapan_burnout_meter
      : [];

    const psikologPenanggungJawab = (rubrikData && rubrikData.psikolog_penanggung_jawab)
      ? rubrikData.psikolog_penanggung_jawab
      : { nama: "Tim Asesmen APACA", sipp: "-" };

    // -----------------------------------------------------------------------
    // 12. SINTESIS RINGKASAN EKSEKUTIF ALA KONSULTASI PSIKOLOG
    // -----------------------------------------------------------------------
    const ringkasanEksekutif = this._composeExecutiveSummary({
      namaPeserta: userSession && userSession.nama_lengkap ? userSession.nama_lengkap : "",
      globalIndex: safeGlobalIndex,
      globalLevelKey,
      globalNorm: matchedGlobalNorm,
      tipologi,
      primaryStressor,
      protectiveFactor,
      isRedFlag,
      hasLocalizedWarning,
      localizedAlerts
    });

    return {
      // Field kompatibilitas versi awal
      isInvalid: false,
      totalRawScore,
      maxRawScore: totalQuestions * 4,
      globalStressIndex: safeGlobalIndex,
      globalLevelKey,
      globalNorm: matchedGlobalNorm,
      isRedFlag,
      dimensionScores,
      dimensionRows,

      // Field Upgrade v2.0-Premium
      metaInstrumen: {
        kode_tes: (rubrikData && rubrikData.kode_tes) || "KS16",
        nama_tes: (rubrikData && rubrikData.nama_tes) || "APACA Academic Stress & Burnout Inventory (AASBI)",
        informasi_umum: (rubrikData && rubrikData.informasi_umum) || "",
        catatan_etika_skrining: (rubrikData && rubrikData.catatan_etika_skrining) || "",
        psikolog_penanggung_jawab: psikologPenanggungJawab
      },
      validity,
      ringkasanEksekutif,
      tahapanBurnoutMeter,
      protokolRedFlag,
      hasLocalizedWarning,
      localizedAlerts,
      tipologi,
      primaryStressor,
      secondaryStressor,
      protectiveFactor,
      arahTekanan,
      topPersonalTriggers,
      matriksDampak,
      panduanIntervensi,
      microInterventions,
      panduanKomunikasiOrtu,
      roadmap14Hari,
      panduanKonsultasi
    };
  },

  /**
   * Memetakan indeks global (%) ke level_key standar di rubrik.json
   */
  _resolveGlobalLevelKey(pct) {
    if (pct >= 76) return "severe";
    if (pct >= 51) return "moderate";
    if (pct >= 26) return "mild";
    return "normal";
  },

  /**
   * Klasifikasi deterministik 6 Tipologi Profil Stres berdasarkan pola kombinasi 4 dimensi
   */
  _classifyTypology(globalIndex, scores, primaryDim) {
    const ax = scores["Academic Anxiety"] || 0;
    const ex = scores["Emotional Exhaustion"] || 0;
    const cy = scores["Burnout (Cynicism)"] || 0;
    const pr = scores["Pressure Source"] || 0;

    const allScores = [ax, ex, cy, pr];
    const maxScore = Math.max(...allScores);
    const minScore = Math.min(...allScores);
    const highCount = allScores.filter(v => v >= 61).length;
    const modHighCount = allScores.filter(v => v >= 51).length;
    const internalAvg3 = (ax + ex + cy) / 3;

    // 1. Zona Resilien & Seimbang (semua dimensi rendah/terkendali)
    if (maxScore <= 40 || (globalIndex <= 35 && maxScore <= 45)) {
      return "resilien_seimbang";
    }

    // 2. Tekanan Eksternal Dominan (Pressure menonjol tajam di atas rata-rata internal)
    if (pr >= 55 && pr >= ax && pr >= ex && pr >= cy && (pr - internalAvg3) >= 12) {
      return "tekanan_eksternal_dominan";
    }

    // 3. Beban Multi-Arah (keempat dimensi tinggi, atau >=3 dimensi tinggi dengan sebaran merata)
    if (highCount === 4 || (highCount >= 3 && (maxScore - minScore) <= 20)) {
      return "beban_multi_arah";
    }

    // 4. Disengaged Burnout (Cynicism tinggi dibarengi Kelelahan Emosional sedang-tinggi)
    if (cy >= 61 && ex >= 51) {
      return "disengaged_burnout";
    }

    // 5. Perfeksionis Tertekan (Kecemasan tinggi, namun Cynicism belum masuk zona tinggi)
    if (ax >= 61 && cy < 61 && ax >= ex) {
      return "perfeksionis_tertekan";
    }

    // 6. Kelelahan Struktural (Exhaustion tinggi, namun makna belajar/Cynicism masih terjaga)
    if (ex >= 61 && cy < 61) {
      return "kelelahan_struktural";
    }

    // 7. Kasus 1 dimensi tinggi tersisa
    if (pr >= 61 && primaryDim === "Pressure Source") {
      return "tekanan_eksternal_dominan";
    }
    if (cy >= 61) {
      return "disengaged_burnout";
    }

    // 8. Zona Sedang/Ringan (tidak ada yang >= 61, tetapi ada elevasi >= 41)
    if (modHighCount >= 3) {
      return "beban_multi_arah";
    }

    if (primaryDim === "Pressure Source" && (pr - internalAvg3) >= 8) {
      return "tekanan_eksternal_dominan";
    }
    if (primaryDim === "Academic Anxiety") return "perfeksionis_tertekan";
    if (primaryDim === "Emotional Exhaustion") return "kelelahan_struktural";
    if (primaryDim === "Burnout (Cynicism)") return "disengaged_burnout";

    return "beban_multi_arah";
  },

  /**
   * Membandingkan tekanan eksternal (Pressure Source) vs ketegangan internal (Anxiety + Exhaustion)
   */
  _analyzePressureDirection(scores, rubrikData) {
    const externalScore = scores["Pressure Source"] || 0;
    const internalAvg = Math.round(((scores["Academic Anxiety"] || 0) + (scores["Emotional Exhaustion"] || 0)) / 2);
    const gap = externalScore - internalAvg;

    let directionKey = "harmonis_seimbang";
    if (externalScore >= 55 && internalAvg >= 55) {
      directionKey = "saling_menguatkan";
    } else if ((gap >= 15 && externalScore >= 45) || (externalScore >= 61 && internalAvg < 55)) {
      directionKey = "eksternal_reaktif";
    } else if ((gap <= -15 && internalAvg >= 45) || (internalAvg >= 61 && externalScore < 55)) {
      directionKey = "internal_perfeksionistik";
    }

    const dirMap = (rubrikData && rubrikData.analisa_arah_tekanan) ? rubrikData.analisa_arah_tekanan : {};
    const detail = dirMap[directionKey] || {
      judul: "Seimbang & Terkendali",
      ringkasan: "-",
      penjelasan: "-",
      arahan_strategis: "-"
    };

    return {
      key: directionKey,
      externalScore,
      internalAvg,
      gap,
      ...detail
    };
  },

  /**
   * Menarik hingga 4 sinyal pernyataan terkuat dari jawaban aktual peserta
   * Memprioritaskan item favorable berskor stres 4 agar natural saat dikutip di laporan.
   */
  _extractTopTriggers(scoredItems, globalIndex, rubrikDim) {
    const withText = scoredItems.filter(item => item.text && item.text.length > 0);
    if (withText.length === 0) return [];

    // Ambil item dengan skor stres maksimal (4/4); jika tidak ada & stres > 25%, ambil skor 3
    let candidates = withText.filter(item => item.stressScore === 4);
    if (candidates.length === 0 && globalIndex > 25) {
      candidates = withText.filter(item => item.stressScore === 3);
    }
    if (candidates.length === 0) return [];

    // Urutkan: skor stres tertinggi -> item favorable lebih dulu -> urutan prioritas klinis
    candidates.sort((a, b) => {
      if (b.stressScore !== a.stressScore) return b.stressScore - a.stressScore;
      if (a.isFavorable !== b.isFavorable) return a.isFavorable ? -1 : 1;
      return this.CLINICAL_PRIORITY.indexOf(a.dimensi) - this.CLINICAL_PRIORITY.indexOf(b.dimensi);
    });

    // Sebarkan agar maksimal 2 item dari dimensi yang sama (supaya peta sinyal lebih berimbang)
    const selected = [];
    const dimCount = {};
    for (const item of candidates) {
      if (selected.length >= 4) break;
      const count = dimCount[item.dimensi] || 0;
      if (count >= 2 && candidates.length > 4) continue;
      dimCount[item.dimensi] = count + 1;

      const dimMeta = rubrikDim[item.dimensi] || {};
      selected.push({
        id: item.id,
        dimensi: item.dimensi,
        judul_dimensi: dimMeta.judul_dimensi || item.dimensi,
        text: item.text,
        isFavorable: item.isFavorable,
        responseLabel: item.responseLabel,
        stressScore: item.stressScore
      });
    }

    return selected;
  },

  /**
   * Menyusun Matriks Prediksi Dampak pada 4 Area Keseharian Belajar
   */
  _buildAcademicImpactMatrix(scores, rubrikData) {
    const matrixConfig = (rubrikData && rubrikData.matriks_dampak_akademik) ? rubrikData.matriks_dampak_akademik : {};
    const rows = [];

    for (const [key, cfg] of Object.entries(matrixConfig)) {
      const dims = Array.isArray(cfg.dimensi_terkait) ? cfg.dimensi_terkait : [];
      const avgScore = dims.length > 0
        ? Math.round(dims.reduce((acc, d) => acc + (scores[d] || 0), 0) / dims.length)
        : 0;

      const tingkatRisiko = avgScore >= 61 ? "Tinggi" :
                            avgScore >= 41 ? "Moderat" : "Rendah";

      const deskripsi = (cfg.level && cfg.level[tingkatRisiko]) ? cfg.level[tingkatRisiko] : "-";

      rows.push({
        key,
        nama_area: cfg.nama_area || key,
        dimensi_terkait: dims,
        skor_risiko: avgScore,
        tingkat_risiko: tingkatRisiko,
        deskripsi
      });
    }

    return rows;
  },

  /**
   * Menyintesis paragraf pembuka ala catatan konsultasi psikolog senior
   */
  _composeExecutiveSummary({
    namaPeserta,
    globalIndex,
    globalLevelKey,
    globalNorm,
    tipologi,
    primaryStressor,
    protectiveFactor,
    isRedFlag,
    hasLocalizedWarning,
    localizedAlerts
  }) {
    const panggilan = namaPeserta && namaPeserta !== "-" ? namaPeserta : "Peserta";

    let pembuka = `Berdasarkan pemetaan psikometrik AASBI, ${panggilan} saat ini berada pada kategori ${globalNorm.kategori} (Indeks Stres Global ${globalIndex}%, ${globalNorm.nama_fase || "Fase Evaluasi"}) dengan kecenderungan pola profil "${tipologi.nama_tipe}".`;

    let tengah = "";
    if (globalLevelKey === "normal") {
      tengah = ` Secara keseluruhan, kapasitas ketahanan mental akademik berada dalam zona yang sehat dan terkendali. Area yang tetap paling bijak dipantau secara preventif adalah ${primaryStressor.judul_dimensi} (${primaryStressor.percentage}%), sementara kekuatan utama ${panggilan} terletak pada ${protectiveFactor.label_kekuatan} (${protectiveFactor.percentage}%).`;
    } else {
      tengah = ` Sumber tekanan yang paling dominan menguras energi saat ini berasal dari aspek ${primaryStressor.judul_dimensi} (${primaryStressor.percentage}% — ${primaryStressor.kondisi}). Di sisi lain, kabar baiknya ${panggilan} masih memiliki modal pemulihan yang relatif terjaga pada aspek ${protectiveFactor.label_kekuatan} (${protectiveFactor.percentage}%) yang dapat dijadikan titik tumpu perbaikan.`;
    }

    let penutup = "";
    if (isRedFlag) {
      penutup = " Mengingat indeks global telah melewati ambang batas kritis (>75%), sangat dianjurkan untuk segera mengaktifkan Protokol Pendampingan 2×24 Jam bersama Konselor/Guru BK dan orang tua guna menurunkan beban tekanan secara aman.";
    } else if (hasLocalizedWarning) {
      const alertNames = localizedAlerts.map(a => `${a.dimensi} (${a.percentage}%)`).join(", ");
      penutup = ` Meski indeks keseluruhan belum menyentuh zona krisis global, ditemukan elevasi tinggi terlokalisasi pada ${alertNames} yang memerlukan perhatian prioritas agar tidak meluas ke aspek belajar lainnya.`;
    } else if (globalLevelKey === "moderate") {
      penutup = " Kondisi ini merupakan jendela intervensi yang sangat strategis: penataan ulang beban belajar, dukungan emosional keluarga, dan praktik teknik regulasi selama 14 hari ke depan berpeluang besar mencegah kondisi berkembang menuju burnout berat.";
    } else {
      penutup = " Fokus utama ke depan adalah merawat ritme istirahat, menjaga kualitas tidur, serta mempertahankan komunikasi terbuka agar performa belajar tetap optimal secara berkelanjutan.";
    }

    return pembuka + tengah + penutup;
  },

  /**
   * Utilitas merapikan nama key snake_case menjadi judul rapi
   */
  _formatKeyTitle(str) {
    return String(str || "")
      .replace(/_/g, " ")
      .replace(/\b\w/g, c => c.toUpperCase());
  },

  /**
   * Mengirimkan Hasil Rekap KS16 ke Google Apps Script
   * Dilengkapi proteksi anti-duplikasi di sessionStorage agar refresh halaman tidak mengirim data ganda.
   */
  async sendRekapToGAS(answers, userSession, evaluationResult) {
    if (!evaluationResult || evaluationResult.isInvalid) return;

    const kodeAkses = (userSession && (userSession.kode_akses || userSession.kode_kegiatan)) || "anon";
    const dedupKey = `pats_rekap_sent_KS16_${kodeAkses}_${evaluationResult.totalRawScore}`;

    try {
      if (typeof sessionStorage !== "undefined" && sessionStorage.getItem(dedupKey) === "1") {
        console.log("Sistem Rekap KS16: Data sesi ini sudah tercatat sebelumnya (skip duplikasi).");
        return;
      }
    } catch (_) {
      // Abaikan jika sessionStorage dibatasi browser
    }

    const dimStr = Object.entries(evaluationResult.dimensionScores || {})
      .map(([d, p]) => `${d}: ${p}%`)
      .join(", ");

    const now = new Date();
    const formattedTimestamp = now.getFullYear() + "-" +
      String(now.getMonth() + 1).padStart(2, "0") + "-" +
      String(now.getDate()).padStart(2, "0") + " " +
      String(now.getHours()).padStart(2, "0") + ":" +
      String(now.getMinutes()).padStart(2, "0") + ":" +
      String(now.getSeconds()).padStart(2, "0");

    const tipologiLabel = (evaluationResult.tipologi && evaluationResult.tipologi.nama_tipe)
      ? ` | ${evaluationResult.tipologi.nama_tipe}`
      : "";

    const payload = {
      timestamp: formattedTimestamp,
      kode_akses: (userSession && userSession.kode_akses) || "-",
      nama_lengkap: (userSession && userSession.nama_lengkap) || "-",
      asal_instansi: (userSession && userSession.asal_instansi) || "Sekolah / Kampus",
      daerah: `${(userSession && userSession.asal_kabupaten) || ""}, ${(userSession && userSession.asal_provinsi) || ""}`
        .replace(/^,\s*|\s*,\s*$/g, "") || (userSession && userSession.asal_daerah) || "Umum",
      kode_modul: "KS16",
      skor_mentah: `Indeks Stres: ${evaluationResult.globalStressIndex}% | RED FLAG: ${evaluationResult.isRedFlag ? "YA" : "TIDAK"}${evaluationResult.hasLocalizedWarning ? " (LOCALIZED ALERT)" : ""}`,
      standard_score: `Profil Dimensi: (${dimStr})`,
      kategori_hasil: `${evaluationResult.globalNorm.kategori}${tipologiLabel}`,
      raw_answers: JSON.stringify(answers || {})
    };

    try {
      await fetch(REKAP_GAS_ENDPOINT, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      try {
        if (typeof sessionStorage !== "undefined") {
          sessionStorage.setItem(dedupKey, "1");
        }
      } catch (_) {}
      console.log("Sistem Rekap KS16: Data AASBI v2.0 berhasil terkirim.");
    } catch (error) {
      console.error("Sistem Rekap Error KS16:", error);
    }
  }
};
