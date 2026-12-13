/* ==========================================================================
   PATS PORTAL - SCORING ENGINE KU2: APACA Work Integrity & Ethics Test (WIET)
   Versi 2.0 - Executive Psychometric Insight & Diagnostic Engine
   ========================================================================== */

const REKAP_GAS_ENDPOINT = "https://script.google.com/macros/s/AKfycbxMq4NjUbe0YCiYRrMXG4TvztEi8B7xpc04Te3JNNV7BBnQSCMFD1CgB0lRBUFDINWY/exec";

const KU2_Scoring = {
  /**
   * Pemetaan Pasangan Item Uji Konsistensi Bersilang (CCI Cross-Check Pairs)
   * Pair 1: Item 46 vs Item 5
   * Pair 2: Item 47 vs Item 14
   * Pair 3: Item 48 vs Item 23
   * Pair 4: Item 49 vs Item 32
   * Pair 5: Item 50 vs Item 10
   */
  consistencyPairs: [
    { itemCross: 46, itemTarget: 5 },
    { itemCross: 47, itemTarget: 14 },
    { itemCross: 48, itemTarget: 23 },
    { itemCross: 49, itemTarget: 32 },
    { itemCross: 50, itemTarget: 10 }
  ],

  /**
   * Urutan prioritas risiko dimensi jika terjadi skor kembar (tie-breaker)
   */
  dimensionRiskPriority: [
    "Risiko Perilaku Kontra-produktif",
    "Kejujuran",
    "Kepatuhan Aturan",
    "Keandalan"
  ],

  /**
   * Mesin Evaluasi Utama KU2 (WIET)
   * Menghasilkan skor psikometrik, audit validitas (LSI & CCI), analisis 4 dimensi,
   * indeks stabilitas profil, tipologi karakter, dinamika antar-dimensi,
   * matriks kesesuaian peran, panduan wawancara BEI, dan roadmap 30-60-90 hari.
   */
  evaluate(answers, soalData, rubrikData) {
    if (!soalData || !soalData.questions) {
      return { isInvalid: true, message: "Data soal tidak ditemukan." };
    }

    const rubrik = rubrikData || {};
    const questionMap = new Map(soalData.questions.map(q => [q.id, q]));

    // =========================================================================
    // 1. HITUNG LIE SCALE INDEX (LSI) - Item 41-45 (5 Item)
    // =========================================================================
    let lieCount = 0;
    for (let i = 41; i <= 45; i++) {
      const userChoiceCode = answers[i];
      const qObj = questionMap.get(i);
      if (qObj && userChoiceCode) {
        const selectedOpt = qObj.options.find(opt => opt.code === userChoiceCode);
        if (selectedOpt && selectedOpt.is_lie) {
          lieCount++;
        }
      }
    }
    const lsiIndex = Math.round((lieCount / 5) * 100);

    // =========================================================================
    // 2. HITUNG CONSISTENCY CHECK INDEX (CCI) - 5 Pasang Item Uji Silang
    // =========================================================================
    let consistentMatches = 0;
    this.consistencyPairs.forEach(pair => {
      const choiceCrossCode = answers[pair.itemCross];
      const choiceTargetCode = answers[pair.itemTarget];

      const qCross = questionMap.get(pair.itemCross);
      const qTarget = questionMap.get(pair.itemTarget);

      if (qCross && qTarget && choiceCrossCode && choiceTargetCode) {
        const optCross = qCross.options.find(opt => opt.code === choiceCrossCode);
        const optTarget = qTarget.options.find(opt => opt.code === choiceTargetCode);

        if (optCross && optTarget && optCross.is_ethical === optTarget.is_ethical) {
          consistentMatches++;
        }
      }
    });
    const cciIndex = Math.round((consistentMatches / 5) * 100);

    // =========================================================================
    // 3. EVALUASI VALIDITAS & GAYA MERESPONS (LSI & CCI)
    // =========================================================================
    const kriteriaValiditas = rubrik.kriteria_validitas || {};
    const lsiThreshold = (kriteriaValiditas.lie_scale && kriteriaValiditas.lie_scale.threshold_persen) || 80;
    const cciThreshold = (kriteriaValiditas.consistency_check && kriteriaValiditas.consistency_check.threshold_persen) || 60;

    const lsiInterpMap = (kriteriaValiditas.lie_scale && kriteriaValiditas.lie_scale.interpretasi_gaya_respons) || {};
    const lsiStyleKey = lsiIndex >= lsiThreshold ? "faking_good" : (lsiIndex >= 40 ? "waspada_citra" : "otentik");
    const lsiStyle = lsiInterpMap[lsiStyleKey] || {
      label: lsiStyleKey === "faking_good" ? "Terindikasi Faking Good" : "Otentik & Realistis",
      keterangan: "-"
    };

    const cciInterpMap = (kriteriaValiditas.consistency_check && kriteriaValiditas.consistency_check.interpretasi_konsistensi) || {};
    const cciStyleKey = cciIndex >= 80 ? "sangat_konsisten" : (cciIndex >= cciThreshold ? "cukup_konsisten" : "inkonsisten");
    const cciStyle = cciInterpMap[cciStyleKey] || {
      label: cciStyleKey === "inkonsisten" ? "Tidak Konsisten" : "Konsisten",
      keterangan: "-"
    };

    let isInvalid = false;
    let invalidReason = "";
    let invalidMessage = "";
    const hasDualValidityIssue = (lsiIndex >= lsiThreshold) && (cciIndex < cciThreshold);

    if (lsiIndex >= lsiThreshold) {
      isInvalid = true;
      invalidReason = "FAKING_GOOD";
      invalidMessage = `Flag: INVALID - HIGH SOCIAL DESIRABILITY / FAKING GOOD (Indeks Kebohongan LSI ${lsiIndex}% ≥ ${lsiThreshold}%). Terindikasi memberikan respons tidak realistis demi pencitraan diri.`;
    } else if (cciIndex < cciThreshold) {
      isInvalid = true;
      invalidReason = "INCONSISTENT";
      invalidMessage = `Flag: INVALID - INCONSISTENT RESPONSES (Indeks Konsistensi CCI ${cciIndex}% < ${cciThreshold}%). Terindikasi pengisian acak atau kontradiktif pada skenario etika.`;
    }

    const advisoriMap = kriteriaValiditas.advisori_invalid || {};
    const invalidAdvisory = isInvalid ? (advisoriMap[invalidReason] || null) : null;

    // =========================================================================
    // 4. AKUMULASI SKOR 4 DIMENSI UTAMA (Item 1-40)
    // =========================================================================
    const dimensionRaw = {
      "Kejujuran": 0,
      "Keandalan": 0,
      "Kepatuhan Aturan": 0,
      "Risiko Perilaku Kontra-produktif": 0
    };

    let rsIntegrityTotal = 0;

    for (let i = 1; i <= 40; i++) {
      const userChoiceCode = answers[i];
      const qObj = questionMap.get(i);
      if (qObj && userChoiceCode) {
        const selectedOpt = qObj.options.find(opt => opt.code === userChoiceCode);
        if (selectedOpt && selectedOpt.is_ethical) {
          if (dimensionRaw[qObj.dimensi] !== undefined) {
            dimensionRaw[qObj.dimensi] += 1;
          }
          rsIntegrityTotal += 1;
        }
      }
    }

    const integrityIndex = Math.round((rsIntegrityTotal / 40) * 100);

    // =========================================================================
    // 5. NORMA GLOBAL & SINTESIS EKSEKUTIF
    // =========================================================================
    const globalNorms = Array.isArray(rubrik.norma_kategorisasi_global) ? rubrik.norma_kategorisasi_global : [];
    let normaCode = "HIGH_RISK";

    if (isInvalid) {
      normaCode = "INVALID";
    } else if (integrityIndex >= 86) {
      normaCode = "HIGH_INTEGRITY";
    } else if (integrityIndex >= 71) {
      normaCode = "RELIABLE";
    } else if (integrityIndex >= 51) {
      normaCode = "MODERATE_RISK";
    } else {
      normaCode = "HIGH_RISK";
    }

    const matchedNorm = globalNorms.find(n => n.kode_norma === normaCode) ||
      globalNorms.find(n => isInvalid ? n.status_validitas === "INVALID" : false) || {
        kode_norma: normaCode,
        kategori: isInvalid ? "Hasil Tidak Valid" : "Evaluasi Integritas",
        label_status: isInvalid ? "INVALID / UNRELIABLE RESPONSES" : normaCode,
        deskripsi_kondisi: isInvalid ? invalidMessage : "-",
        profil_karakter: "-",
        rekomendasi_penempatan: "-",
        gaya_pengawasan_optimal: "-",
        sintesis_eksekutif: "-"
      };

    // =========================================================================
    // 6. BREAKDOWN 4 DIMENSI UTAMA (10 Item per Dimensi)
    // =========================================================================
    const dimensionScores = {};
    const dimensionRows = [];
    const rubrikDim = rubrik.rubrik_dimensi_utama || {};

    for (const [dimKey, rs] of Object.entries(dimensionRaw)) {
      const pct = Math.round((rs / 10) * 100);
      dimensionScores[dimKey] = pct;

      const levelKey = pct >= 81 ? "Tinggi (81% - 100%)" :
                       pct >= 51 ? "Sedang (51% - 80%)" : "Rendah (0% - 50%)";

      const dimInfo = rubrikDim[dimKey] || {};
      const dimAnalisis = (dimInfo.analisis_tingkat_skor && dimInfo.analisis_tingkat_skor[levelKey])
        ? dimInfo.analisis_tingkat_skor[levelKey]
        : {};

      dimensionRows.push({
        dimensi: dimKey,
        judul_dimensi: dimInfo.judul_dimensi || dimKey,
        nama_singkat: dimInfo.nama_singkat || dimKey,
        deskripsi_dimensi: dimInfo.deskripsi || "-",
        rs: rs,
        percentage: pct,
        level: levelKey.split(" ")[0],
        level_key: levelKey,
        kondisi: dimAnalisis.kondisi || "-",
        interpretasi: dimAnalisis.interpretasi || "-",
        manifestasi_perilaku: dimAnalisis.manifestasi_perilaku || "-",
        pemicu_risiko: dimAnalisis.pemicu_risiko || "-",
        kebiasaan_mikro: dimAnalisis.kebiasaan_mikro || "-",
        saran_pengembangan: dimAnalisis.saran_pengembangan || "-",
        jangkar_kekuatan: dimInfo.jangkar_kekuatan || { modal_karier: "-", kontribusi_tim: "-" },
        titik_buta: dimInfo.titik_buta || { risiko_utama: "-", early_warning_signs: "-" }
      });
    }

    // =========================================================================
    // 7. STABILITAS PROFIL ETIKA, JANGKAR KEKUATAN & TITIK BUTA UTAMA
    // =========================================================================
    // Urutkan dari skor tertinggi ke terendah untuk mencari Kekuatan Utama
    const sortedHighest = [...dimensionRows].sort((a, b) => {
      if (b.percentage !== a.percentage) return b.percentage - a.percentage;
      return this.dimensionRiskPriority.indexOf(b.dimensi) - this.dimensionRiskPriority.indexOf(a.dimensi);
    });

    // Urutkan dari skor terendah ke tertinggi (dengan prioritas risiko CWB -> Kejujuran -> Kepatuhan -> Keandalan)
    const sortedLowest = [...dimensionRows].sort((a, b) => {
      if (a.percentage !== b.percentage) return a.percentage - b.percentage;
      return this.dimensionRiskPriority.indexOf(a.dimensi) - this.dimensionRiskPriority.indexOf(b.dimensi);
    });

    const topStrength = sortedHighest[0];
    const primaryBlindSpot = sortedLowest[0];
    const lowestTwoDimensions = sortedLowest.slice(0, 2);

    const spreadGap = topStrength.percentage - primaryBlindSpot.percentage;
    const stabilityKey = spreadGap <= 20 ? "konsisten_merata" :
                         spreadGap <= 39 ? "fluktuatif_moderat" : "timpang_situasional";

    const stabilityMap = rubrik.stabilitas_profil_etika || {};
    const stabilityInfo = stabilityMap[stabilityKey] || {
      label: "Profil Etika",
      deskripsi: "-",
      implikasi_perilaku: "-"
    };

    const ethicalStability = {
      kode: stabilityKey,
      spreadGap: spreadGap,
      highestDim: { dimensi: topStrength.nama_singkat, percentage: topStrength.percentage },
      lowestDim: { dimensi: primaryBlindSpot.nama_singkat, percentage: primaryBlindSpot.percentage },
      label: stabilityInfo.label,
      deskripsi: stabilityInfo.deskripsi,
      implikasi_perilaku: stabilityInfo.implikasi_perilaku
    };

    // =========================================================================
    // 8. DETEKSI HIGH ETHICAL RISK FLAG (Protokol Risiko CWB)
    // =========================================================================
    const cwbScore = dimensionScores["Risiko Perilaku Kontra-produktif"] || 0;
    const highEthicalRiskFlag = cwbScore <= 60;
    const protokolFlag = rubrik.protokol_flag_risiko || {
      kode_flag: "HIGH ETHICAL RISK FLAG",
      tindakan_wajib: "Diperlukan pemeriksaan rekam jejak mendalam dan wawancara etika situasional.",
      langkah_mitigasi_hr: []
    };

    // =========================================================================
    // 9. KLASIFIKASI TIPOLOGI KARAKTER ETIKA (7 Pola Komprehensif)
    // =========================================================================
    const tipologiList = Array.isArray(rubrik.matriks_tipologi_karakter_etika) ? rubrik.matriks_tipologi_karakter_etika : [];
    const honesty = dimensionScores["Kejujuran"];
    const reliability = dimensionScores["Keandalan"];
    const compliance = dimensionScores["Kepatuhan Aturan"];
    const allDimValues = [honesty, reliability, compliance, cwbScore];

    let targetIdPola = "SITUATIONAL_COMPROMISER";

    if (integrityIndex <= 50 || cwbScore <= 50) {
      targetIdPola = "HIGH_VULNERABILITY";
    } else if (integrityIndex >= 86 && allDimValues.every(s => s >= 80)) {
      targetIdPola = "STALWART";
    } else if (integrityIndex >= 75 && allDimValues.every(s => s >= 70)) {
      targetIdPola = "PRINCIPLED_GUARDIAN";
    } else if (reliability >= 80 && compliance <= 60) {
      targetIdPola = "PRAGMATIC_EXECUTOR";
    } else if (compliance >= 80 && reliability <= 60) {
      targetIdPola = "PROCEDURAL_LOYALIST";
    } else if (honesty >= 80 && (compliance <= 60 || reliability <= 60)) {
      targetIdPola = "TRANSPARENT_IMPROVISER";
    } else {
      targetIdPola = "SITUATIONAL_COMPROMISER";
    }

    const matchedTipologi = tipologiList.find(t => t.id_pola === targetIdPola) || tipologiList[0] || {
      id_pola: targetIdPola,
      nama_pola: "Profil Karakter Etika",
      tagline: "-",
      analisis_karakter: "-",
      kekuatan_utama: "-",
      risiko_tersembunyi: "-",
      rekomendasi_karir: "-"
    };

    // =========================================================================
    // 10. DINAMIKA INTERAKSI ANTAR-DIMENSI (Cross-Dimensional Insights)
    // =========================================================================
    const dinamikaMap = rubrik.dinamika_interaksi_dimensi || {};
    const hVsCMap = dinamikaMap.kejujuran_vs_kepatuhan || {};
    const rVsCwbMap = dinamikaMap.keandalan_vs_cwb || {};

    let hVsCKey = "selaras_tinggi";
    if (honesty >= 75 && compliance >= 75) {
      hVsCKey = "selaras_tinggi";
    } else if (honesty >= 75 && compliance <= 65) {
      hVsCKey = "jujur_tinggi_patuh_rendah";
    } else if (compliance >= 75 && honesty <= 65) {
      hVsCKey = "patuh_tinggi_jujur_rendah";
    } else if (honesty <= 60 && compliance <= 60) {
      hVsCKey = "selaras_rentan";
    } else {
      hVsCKey = ((honesty + compliance) / 2 >= 70) ? "selaras_tinggi" : "selaras_rentan";
    }

    let rVsCwbKey = "selaras_tinggi";
    if (reliability >= 75 && cwbScore >= 75) {
      rVsCwbKey = "selaras_tinggi";
    } else if (reliability >= 75 && cwbScore <= 65) {
      rVsCwbKey = "andal_tinggi_cwb_rendah";
    } else if (cwbScore >= 75 && reliability <= 65) {
      rVsCwbKey = "cwb_tinggi_andal_rendah";
    } else if (reliability <= 60 && cwbScore <= 60) {
      rVsCwbKey = "selaras_rentan";
    } else {
      rVsCwbKey = ((reliability + cwbScore) / 2 >= 70) ? "selaras_tinggi" : "selaras_rentan";
    }

    const crossDimensionalInsights = {
      kejujuran_vs_kepatuhan: {
        kode: hVsCKey,
        skor_a: { nama: "Kejujuran", nilai: honesty },
        skor_b: { nama: "Kepatuhan Aturan", nilai: compliance },
        ...(hVsCMap[hVsCKey] || { judul: "-", analisis: "-" })
      },
      keandalan_vs_cwb: {
        kode: rVsCwbKey,
        skor_a: { nama: "Keandalan", nilai: reliability },
        skor_b: { nama: "Resistensi CWB", nilai: cwbScore },
        ...(rVsCwbMap[rVsCwbKey] || { judul: "-", analisis: "-" })
      }
    };

    // =========================================================================
    // 11. MATRIKS KESESUAIAN PERAN & KLASIFIKASI KELAYAKAN (5 Klaster Jabatan)
    // =========================================================================
    const roleFitMatrix = this.evaluateRoleFit(
      { integrityIndex, honesty, reliability, compliance, cwbScore, highEthicalRiskFlag },
      rubrik.matriks_kesesuaian_peran
    );

    // =========================================================================
    // 12. PANDUAN WAWANCARA VERIFIKASI (BEI) BERDASARKAN 2 DIMENSI TERENDAH
    // =========================================================================
    const beiBank = rubrik.panduan_wawancara_bei || {};
    const beiInterviewGuide = lowestTwoDimensions.map(dimRow => {
      const beiItem = beiBank[dimRow.dimensi] || {};
      return {
        dimensi: dimRow.dimensi,
        judul_dimensi: dimRow.judul_dimensi,
        percentage: dimRow.percentage,
        kondisi: dimRow.kondisi,
        fokus_verifikasi: beiItem.fokus_verifikasi || "-",
        pertanyaan_probing: Array.isArray(beiItem.pertanyaan_probing) ? beiItem.pertanyaan_probing : [],
        green_flags: Array.isArray(beiItem.green_flags) ? beiItem.green_flags : [],
        red_flags: Array.isArray(beiItem.red_flags) ? beiItem.red_flags : []
      };
    });

    // =========================================================================
    // 13. PANDUAN COACHING DINAMIS & ROADMAP AKSI 30-60-90 HARI
    // =========================================================================
    const coachingMap = rubrik.panduan_pengembangan_dan_coaching || {};
    const activeCoachingKey = isInvalid ? "MODERATE_RISK" : normaCode;
    const coachingGuidance = coachingMap[activeCoachingKey] || coachingMap["RELIABLE"] || {
      untuk_individu: { refleksi_diri: "-", langkah_konkret: "-" },
      untuk_atasan_pembimbing: { supervisi_etis: "-", pembinaan: "-" },
      untuk_organisasi_hr: { sistem_mitigasi: "-", budaya_organisasi: "-" }
    };

    const roadmapData = rubrik.roadmap_aksi_30_60_90 || {};
    const programPerDim = roadmapData.program_per_dimensi || {};
    const targetProgram = programPerDim[primaryBlindSpot.dimensi] || {};

    const actionRoadmap = {
      target_dimensi: primaryBlindSpot.dimensi,
      judul_dimensi: primaryBlindSpot.judul_dimensi,
      percentage: primaryBlindSpot.percentage,
      kondisi: primaryBlindSpot.kondisi,
      pertanyaan_uji_etika: Array.isArray(roadmapData.pertanyaan_uji_etika) ? roadmapData.pertanyaan_uji_etika : [],
      fase_30_hari: targetProgram.fase_30_hari || { judul_fase: "Hari 1–30", aktivitas: "-" },
      fase_60_hari: targetProgram.fase_60_hari || { judul_fase: "Hari 31–60", aktivitas: "-" },
      fase_90_hari: targetProgram.fase_90_hari || { judul_fase: "Hari 61–90", aktivitas: "-" }
    };

    // =========================================================================
    // RETURN OBJEK EVALUASI LENGKAP
    // =========================================================================
    return {
      // Metadata Rubrik & Penanggung Jawab
      kodeTes: rubrik.kode_tes || "KU2",
      namaTes: rubrik.nama_tes || "APACA Work Integrity & Ethics Test (WIET)",
      informasiUmum: rubrik.informasi_umum || "",
      psikologPenanggungJawab: rubrik.psikolog_penanggung_jawab || {
        nama: "Tim Asesmen APACA",
        sipp: "-"
      },

      // Status Validitas
      isInvalid: isInvalid,
      invalidReason: invalidReason,
      invalidMessage: invalidMessage,
      hasDualValidityIssue: hasDualValidityIssue,
      lsiIndex: lsiIndex,
      cciIndex: cciIndex,
      validityDetails: {
        lsiStyle: lsiStyle,
        cciStyle: cciStyle
      },
      invalidAdvisory: invalidAdvisory,

      // Skor Global & Norma
      rsIntegrityTotal: rsIntegrityTotal,
      integrityIndex: integrityIndex,
      normaCode: normaCode,
      globalNorm: matchedNorm,

      // Dimensi & Stabilitas Profil
      dimensionScores: dimensionScores,
      dimensionRows: dimensionRows,
      ethicalStability: ethicalStability,
      topStrength: topStrength,
      primaryBlindSpot: primaryBlindSpot,
      lowestTwoDimensions: lowestTwoDimensions,

      // Flag Risiko & Tipologi
      highEthicalRiskFlag: highEthicalRiskFlag,
      protokolFlagRisiko: protokolFlag,
      matchedTipologi: matchedTipologi,

      // Analisa Konsultasi Lanjutan
      crossDimensionalInsights: crossDimensionalInsights,
      roleFitMatrix: roleFitMatrix,
      beiInterviewGuide: beiInterviewGuide,
      coachingGuidance: coachingGuidance,
      actionRoadmap: actionRoadmap
    };
  },

  /**
   * Helper Evaluasi Kesesuaian Peran pada 5 Klaster Jabatan
   */
  evaluateRoleFit(scores, matriksPeran) {
    const data = matriksPeran || {};
    const klasterList = Array.isArray(data.klaster_jabatan) ? data.klaster_jabatan : [];
    const levelMap = data.level_kelayakan || {};
    const { integrityIndex, honesty, reliability, compliance, cwbScore, highEthicalRiskFlag } = scores;

    const rules = [
      // 1. Keuangan, Akuntansi, & Pengelolaan Kas/Aset
      () => {
        if (honesty >= 80 && cwbScore >= 80 && integrityIndex >= 80) {
          return {
            kode: "SANGAT_DIREKOMENDASIKAN",
            catatan: `Kejujuran (${honesty}%) dan Resistensi CWB (${cwbScore}%) sangat kokoh untuk menjaga akurasi pelaporan serta keamanan aset finansial.`
          };
        }
        if (honesty >= 70 && cwbScore >= 70 && integrityIndex >= 70) {
          return {
            kode: "LAYAK_DENGAN_SUPERVISI",
            catatan: `Memiliki dasar integritas keuangan yang baik (CWB ${cwbScore}%), namun tetap disarankan menerapkan rekonsiliasi dan audit rutin.`
          };
        }
        if (honesty >= 60 && cwbScore >= 60 && integrityIndex >= 60) {
          return {
            kode: "PERLU_KONTROL_KETAT",
            catatan: `Terdapat celah moderat pada transparansi atau ketahanan CWB (${cwbScore}%); wajib menggunakan sistem otorisasi berjenjang (maker-checker).`
          };
        }
        return {
          kode: "TIDAK_DIREKOMENDASIKAN",
          catatan: `Skor Kejujuran (${honesty}%) atau Resistensi CWB (${cwbScore}%) berada di zona rentan untuk memegang akses kas, pembukuan, maupun aset bernilai tinggi.`
        };
      },

      // 2. Audit Internal, Kepatuhan (Compliance), & Legal
      () => {
        if (compliance >= 80 && honesty >= 80 && integrityIndex >= 80) {
          return {
            kode: "SANGAT_DIREKOMENDASIKAN",
            catatan: `Disiplin prosedural (${compliance}%) dan objektivitas fakta (${honesty}%) sangat memadai untuk menegakkan tata kelola dan audit.`
          };
        }
        if (compliance >= 70 && honesty >= 70 && integrityIndex >= 70) {
          return {
            kode: "LAYAK_DENGAN_SUPERVISI",
            catatan: `Kepatuhan aturan berada pada kategori baik (${compliance}%), efektif menjalankan fungsi verifikasi dengan pedoman standar yang baku.`
          };
        }
        if (compliance >= 60 && honesty >= 60 && integrityIndex >= 60) {
          return {
            kode: "PERLU_KONTROL_KETAT",
            catatan: `Kepatuhan prosedur masih bersifat selektif (${compliance}%); berisiko melonggarkan standar pemeriksaan saat menghadapi tekanan sosial.`
          };
        }
        return {
          kode: "TIDAK_DIREKOMENDASIKAN",
          catatan: `Skor Kepatuhan Aturan (${compliance}%) belum memenuhi syarat ketegasan prosedural yang dituntut pada fungsi audit maupun legal.`
        };
      },

      // 3. Pengadaan (Procurement), Purchasing, & Relasi Vendor
      () => {
        if (cwbScore >= 80 && compliance >= 75 && integrityIndex >= 78) {
          return {
            kode: "SANGAT_DIREKOMENDASIKAN",
            catatan: `Benteng penolakan gratifikasi dan konflik kepentingan sangat kuat (CWB ${cwbScore}%), aman bernegosiasi langsung dengan pihak eksternal.`
          };
        }
        if (cwbScore >= 70 && compliance >= 65 && integrityIndex >= 70) {
          return {
            kode: "LAYAK_DENGAN_SUPERVISI",
            catatan: `Cukup tahan terhadap potensi konflik kepentingan (CWB ${cwbScore}%), disarankan tetap menggunakan sistem tender terbuka dan komite seleksi.`
          };
        }
        if (cwbScore >= 60 && compliance >= 55 && integrityIndex >= 58) {
          return {
            kode: "PERLU_KONTROL_KETAT",
            catatan: `Memiliki kerentanan moderat terhadap kompromi vendor (CWB ${cwbScore}%); dilarang mengambil keputusan seleksi pemasok secara tunggal.`
          };
        }
        return {
          kode: "TIDAK_DIREKOMENDASIKAN",
          catatan: `Risiko tinggi terhadap gratifikasi terselubung atau konflik kepentingan (CWB ${cwbScore}%) apabila berinteraksi langsung dengan vendor.`
        };
      },

      // 4. Kepemimpinan Tim (Managerial) & Akses Data Rahasia
      () => {
        if (integrityIndex >= 80 && cwbScore >= 75 && honesty >= 75 && !highEthicalRiskFlag) {
          return {
            kode: "SANGAT_DIREKOMENDASIKAN",
            catatan: `Indeks Integritas Global (${integrityIndex}%) memberikan kapasitas keteladanan moral yang kuat untuk memimpin tim dan menjaga kerahasiaan strategis.`
          };
        }
        if (integrityIndex >= 70 && cwbScore >= 70 && !highEthicalRiskFlag) {
          return {
            kode: "LAYAK_DENGAN_SUPERVISI",
            catatan: `Mampu menjaga etika kepemimpinan harian dengan baik (Indeks ${integrityIndex}%), didukung evaluasi tata kelola berkala dari manajemen atas.`
          };
        }
        if (integrityIndex >= 58 && cwbScore >= 60) {
          return {
            kode: "PERLU_KONTROL_KETAT",
            catatan: `Ketahanan etika masih fluktuatif saat tertekan target; perlu pembatasan akses data rahasia dan kalibrasi keputusan manajerial secara rutin.`
          };
        }
        return {
          kode: "TIDAK_DIREKOMENDASIKAN",
          catatan: `Belum disarankan memegang wewenang manajerial penuh atau akses informasi konfidensial karena berisiko menciptakan budaya kerja permisif.`
        };
      },

      // 5. Operasional, Teknis, & Pelayanan Klien
      () => {
        if (reliability >= 80 && compliance >= 70 && integrityIndex >= 75) {
          return {
            kode: "SANGAT_DIREKOMENDASIKAN",
            catatan: `Keandalan eksekusi tugas (${reliability}%) dan kepatuhan standar operasional (${compliance}%) sangat mendukung konsistensi layanan.`
          };
        }
        if (reliability >= 65 && compliance >= 60 && integrityIndex >= 65) {
          return {
            kode: "LAYAK_DENGAN_SUPERVISI",
            catatan: `Dapat menjalankan tugas operasional secara efektif (${reliability}%) dengan alur kerja dan target harian yang terstruktur.`
          };
        }
        if (reliability >= 50 && integrityIndex >= 51) {
          return {
            kode: "PERLU_KONTROL_KETAT",
            catatan: `Memerlukan pemantauan progres rutin untuk mencegah keterlambatan komitmen tugas (Keandalan ${reliability}%) maupun jalan pintas SOP.`
          };
        }
        return {
          kode: "TIDAK_DIREKOMENDASIKAN",
          catatan: `Kedisiplinan komitmen kerja (${reliability}%) dan kepatuhan aturan (${compliance}%) masih memerlukan pembinaan dasar sebelum terjun operasional.`
        };
      }
    ];

    return klasterList.map((klaster, idx) => {
      const evalOutcome = rules[idx] ? rules[idx]() : { kode: "LAYAK_DENGAN_SUPERVISI", catatan: "-" };
      const levelDetail = levelMap[evalOutcome.kode] || {
        label: evalOutcome.kode,
        warna: "#0284c7",
        keterangan: "-"
      };

      return {
        nama_klaster: klaster.nama_klaster,
        bobot_kritis: klaster.bobot_kritis,
        kode_kelayakan: evalOutcome.kode,
        label_kelayakan: levelDetail.label,
        warna: levelDetail.warna,
        keterangan_umum: levelDetail.keterangan,
        alasan_evaluasi: evalOutcome.catatan
      };
    });
  },

  /**
   * Menyusun Payload dan Mengirimkan Hasil Rekap KU2 ke Google Sheets via GAS
   */
  async sendRekapToGAS(answers, userSession, evaluationResult) {
    const dimStr = Object.entries(evaluationResult.dimensionScores)
      .map(([d, p]) => `${d}: ${p}%`)
      .join(", ");

    const now = new Date();
    const formattedTimestamp = now.getFullYear() + "-" +
      String(now.getMonth() + 1).padStart(2, "0") + "-" +
      String(now.getDate()).padStart(2, "0") + " " +
      String(now.getHours()).padStart(2, "0") + ":" +
      String(now.getMinutes()).padStart(2, "0") + ":" +
      String(now.getSeconds()).padStart(2, "0");

    const tipologiNama = evaluationResult.matchedTipologi ? evaluationResult.matchedTipologi.nama_pola : "-";

    const payload = {
      timestamp: formattedTimestamp,
      kode_akses: userSession.kode_akses || "-",
      nama_lengkap: userSession.nama_lengkap || "-",
      asal_instansi: userSession.asal_instansi || "Sekolah / Perusahaan",
      daerah: `${userSession.asal_kabupaten || ""}, ${userSession.asal_provinsi || ""}`.replace(/^,\s*|\s*,\s*$/g, "") || "Umum",
      kode_modul: "KU2",
      skor_mentah: `Indeks: ${evaluationResult.integrityIndex}% | Validitas: ${evaluationResult.isInvalid ? "INVALID (" + evaluationResult.invalidReason + ")" : "VALID"} | LSI: ${evaluationResult.lsiIndex}% | CCI: ${evaluationResult.cciIndex}%`,
      standard_score: `4 Dimensi: (${dimStr})`,
      kategori_hasil: `Status: ${evaluationResult.globalNorm.label_status} | Tipologi: ${tipologiNama} | Risk Flag: ${evaluationResult.highEthicalRiskFlag ? "ACTIVE" : "NORMAL"}`,
      raw_answers: JSON.stringify(answers)
    };

    try {
      fetch(REKAP_GAS_ENDPOINT, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      console.log("Sistem Rekap KU2 v2.0: Data WIET berhasil terkirim.");
    } catch (error) {
      console.error("Sistem Rekap Error KU2:", error);
    }
  }
};
