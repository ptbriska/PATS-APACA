/* ==========================================================================
   PATS PORTAL - SCORING ENGINE KU1: APACA Grit & Growth Mindset Inventory (AGMI)
   Versi 2.0-Premium | Dual Output, Gap Analysis, Executive Brief & Dynamic Coaching
   ========================================================================== */

const REKAP_GAS_ENDPOINT = "https://script.google.com/macros/s/AKfycbxMq4NjUbe0YCiYRrMXG4TvztEi8B7xpc04Te3JNNV7BBnQSCMFD1CgB0lRBUFDINWY/exec";

const KU1_Scoring = {
  /**
   * Mengevaluasi seluruh 40 butir AGMI dan mengekstrak paket diagnostik lengkap:
   * 1. Validitas Respons (Careless Responding Check & Integrity Metadata)
   * 2. Dual Output: Indeks Grit (0-100%) & Indeks Growth Mindset (RS 20-80 & 0-100%)
   * 3. Breakdown 4 Dimensi Utama (beserta manifestasi, risiko, & latihan mikro)
   * 4. Kekuatan Dominan (#1 Modal) & Area Prioritas (#1 Titik Ungkit)
   * 5. Dinamika Lintas-Dimensi (3 Analisis Gap: Internal Grit, Internal Mindset, Sinkronisasi Pilar)
   * 6. Tipologi Kombinasi 4 Arketipe (tanpa celah skor 61-64%) + Action Plan 30 Hari + Refleksi
   * 7. Executive Brief Personal & Panduan Coaching Dinamis 3 Pihak
   *
   * @param {Object} answers - Peta jawaban peserta { [questionId]: 1|2|3|4 }
   * @param {Object} soalData - Konten dari soal.json
   * @param {Object} rubrikData - Konten dari rubrik.json (v2.0-Premium)
   * @param {Object|null} userSession - (Opsional) Data sesi peserta untuk personalisasi nama
   */
  evaluate(answers, soalData, rubrikData, userSession = null) {
    const safeAnswers = answers || {};
    const safeRubrik = rubrikData || {};
    const metEtika = safeRubrik.catatan_metodologi_dan_etika || {};

    // =========================================================================
    // 1. VALIDATION & CARELESS RESPONDING CHECK (40 ITEM)
    // =========================================================================
    const answerValues = Object.values(safeAnswers).filter(v => v !== null && v !== undefined && v !== "");
    const totalAnswered = answerValues.length;
    const uniqueAnswers = new Set(answerValues.map(v => String(v)));

    if (totalAnswered >= 40 && uniqueAnswers.size === 1) {
      return {
        isInvalid: true,
        message: "Flag: INVALID - CARELESS RESPONDING (Jawaban terdeteksi seragam pada seluruh 40 butir soal)."
      };
    }

    const validityInfo = {
      isValid: true,
      label: metEtika.label_validitas_lolos || "TERVERIFIKASI & KONSISTEN",
      deskripsi: metEtika.deskripsi_validitas_lolos || "Pola jawaban menunjukkan variasi respons yang wajar dan layak dijadikan dasar refleksi pengembangan diri.",
      totalAnswered: totalAnswered,
      uniqueChoices: uniqueAnswers.size
    };

    // =========================================================================
    // 2. AKUMULASI SKOR MENTAH PER DIMENSI (STS=1, TS=2, S=3, SS=4)
    // =========================================================================
    const dimensionOrder = [
      "Consistency of Interest",
      "Perseverance of Effort",
      "Belief in Malleability",
      "Response to Challenge"
    ];

    const dimensionRaw = {
      "Consistency of Interest": 0,
      "Perseverance of Effort": 0,
      "Belief in Malleability": 0,
      "Response to Challenge": 0
    };

    if (soalData && Array.isArray(soalData.questions)) {
      soalData.questions.forEach(q => {
        const userVal = Number(safeAnswers[q.id]) || 1;
        const dimName = q.dimensi;

        // Favorable: 1->1, 2->2, 3->3, 4->4
        // Unfavorable: 1->4, 2->3, 3->2, 4->1
        const itemScore = q.is_favorable ? userVal : (5 - userVal);

        if (dimensionRaw[dimName] !== undefined) {
          dimensionRaw[dimName] += itemScore;
        }
      });
    }

    // =========================================================================
    // 3. KALKULASI DUAL OUTPUT (GRIT & GROWTH MINDSET)
    // =========================================================================

    // --- A. PILAR GRIT (Dimensi 1 + Dimensi 2 | RS: 20 - 80) ---
    const rsGrit = dimensionRaw["Consistency of Interest"] + dimensionRaw["Perseverance of Effort"];
    const safeGritIndex = this._clampPercent(Math.round(((rsGrit - 20) / 60) * 100));

    const gritNorms = Array.isArray(safeRubrik.norma_kategorisasi_grit) ? safeRubrik.norma_kategorisasi_grit : [];
    const matchedGritNorm = gritNorms.find(n => {
      if (typeof n.min_persen === "number" && typeof n.max_persen === "number") {
        return safeGritIndex >= n.min_persen && safeGritIndex <= n.max_persen;
      }
      if (safeGritIndex >= 81) return n.rentang_skor_persen === "81% - 100%";
      if (safeGritIndex >= 61) return n.rentang_skor_persen === "61% - 80%";
      if (safeGritIndex >= 41) return n.rentang_skor_persen === "41% - 60%";
      return n.rentang_skor_persen === "0% - 40%";
    }) || {
      rentang_skor_persen: "-",
      t_score: "-",
      kategori: "Moderate Grit",
      label_status: "MODERATE GRIT",
      makna_normatif: "-",
      deskripsi_kondisi: "-",
      dampak_perilaku: "-",
      tindakan_lanjutan: "-"
    };

    // --- B. PILAR GROWTH MINDSET (Dimensi 3 + Dimensi 4 | RS: 20 - 80) ---
    const rsMindset = dimensionRaw["Belief in Malleability"] + dimensionRaw["Response to Challenge"];
    const safeMindsetIndex = this._clampPercent(Math.round(((rsMindset - 20) / 60) * 100));

    const mindsetNorms = Array.isArray(safeRubrik.norma_kategorisasi_mindset) ? safeRubrik.norma_kategorisasi_mindset : [];
    const matchedMindsetNorm = mindsetNorms.find(n => {
      if (typeof n.min_rs === "number" && typeof n.max_rs === "number") {
        return rsMindset >= n.min_rs && rsMindset <= n.max_rs;
      }
      if (rsMindset >= 66) return n.skor_mentah === "66 - 80";
      if (rsMindset >= 51) return n.skor_mentah === "51 - 65";
      if (rsMindset >= 36) return n.skor_mentah === "36 - 50";
      return n.skor_mentah === "20 - 35";
    }) || {
      rentang_skor_persen: "-",
      skor_mentah: "-",
      tipologi: "Leaning Growth",
      label_status: "LEANING GROWTH",
      makna_normatif: "-",
      deskripsi_kondisi: "-",
      dampak_perilaku: "-",
      tindakan_lanjutan: "-"
    };

    // =========================================================================
    // 4. BREAKDOWN 4 DIMENSI UTAMA (10 ITEM PER DIMENSI | RS: 10 - 40)
    // =========================================================================
    const dimensionScores = {};
    const dimensionRows = [];
    const rubrikDim = safeRubrik.rubrik_dimensi_utama || {};

    dimensionOrder.forEach((dimKey, idx) => {
      const rs = dimensionRaw[dimKey];
      const safePct = this._clampPercent(Math.round(((rs - 10) / 30) * 100));
      dimensionScores[dimKey] = safePct;

      const levelKey = safePct >= 61
        ? "Tinggi (61% - 100%)"
        : safePct >= 41
          ? "Sedang (41% - 60%)"
          : "Rendah (0% - 40%)";

      const dimInfo = rubrikDim[dimKey] || {};
      const dimAnalisis = (dimInfo.analisis_tingkat_skor && dimInfo.analisis_tingkat_skor[levelKey])
        ? dimInfo.analisis_tingkat_skor[levelKey]
        : {};

      dimensionRows.push({
        dimensi: dimKey,
        judul_dimensi: dimInfo.judul_dimensi || dimKey,
        pilar: dimInfo.pilar || (idx < 2 ? "Grit" : "Growth Mindset"),
        deskripsi: dimInfo.deskripsi || "-",
        rs: rs,
        percentage: safePct,
        level: levelKey.split(" ")[0],
        levelKey: levelKey,
        kondisi: dimAnalisis.kondisi || "-",
        interpretasi: dimAnalisis.interpretasi || "-",
        manifestasi_perilaku: Array.isArray(dimAnalisis.manifestasi_perilaku) ? dimAnalisis.manifestasi_perilaku : [],
        risiko_dampak: dimAnalisis.risiko_dampak || "-",
        saran_pengembangan: dimAnalisis.saran_pengembangan || "-",
        latihan_mikro: dimAnalisis.latihan_mikro || "-",
        narasi_kekuatan_dominan: dimInfo.narasi_kekuatan_dominan || "-",
        narasi_area_prioritas: dimInfo.narasi_area_prioritas || "-"
      });
    });

    // =========================================================================
    // 5. DETEKSI KEKUATAN DOMINAN (#1 MODAL) & AREA PRIORITAS (#1 TITIK UNGKIT)
    // =========================================================================
    // Urutkan berdasarkan RS mentah (lebih presisi sebelum pembulatan persentase)
    const sortedDesc = [...dimensionRows].sort((a, b) => (b.rs - a.rs) || (b.percentage - a.percentage));
    const sortedAsc = [...dimensionRows].sort((a, b) => (a.rs - b.rs) || (a.percentage - b.percentage));

    const topDim = sortedDesc[0];
    const bottomDim = sortedAsc[0];
    const spreadPct = topDim.percentage - bottomDim.percentage;

    const strengthAndPriority = {
      isUniformProfile: spreadPct <= 5,
      spreadPct: spreadPct,
      kekuatanDominan: {
        dimensi: topDim.dimensi,
        judul_dimensi: topDim.judul_dimensi,
        pilar: topDim.pilar,
        percentage: topDim.percentage,
        rs: topDim.rs,
        kondisi: topDim.kondisi,
        narasi: topDim.narasi_kekuatan_dominan
      },
      areaPrioritas: {
        dimensi: bottomDim.dimensi,
        judul_dimensi: bottomDim.judul_dimensi,
        pilar: bottomDim.pilar,
        percentage: bottomDim.percentage,
        rs: bottomDim.rs,
        kondisi: bottomDim.kondisi,
        narasi: bottomDim.narasi_area_prioritas,
        latihan_mikro: bottomDim.latihan_mikro
      }
    };

    // =========================================================================
    // 6. DINAMIKA LINTAS-DIMENSI (GAP ANALYSIS)
    // =========================================================================
    const gapBank = safeRubrik.dinamika_gap_analysis || {};
    const gapThreshold = typeof gapBank.threshold_gap_persen === "number" ? gapBank.threshold_gap_persen : 15;

    const pctConsistency = dimensionScores["Consistency of Interest"];
    const pctPerseverance = dimensionScores["Perseverance of Effort"];
    const pctBelief = dimensionScores["Belief in Malleability"];
    const pctResponse = dimensionScores["Response to Challenge"];

    // 6A. Dinamika Internal Grit (Perseverance vs Consistency)
    const diffGrit = pctPerseverance - pctConsistency;
    const avgGritDim = (pctPerseverance + pctConsistency) / 2;
    let gritGapKey = "seimbang_sedang";
    if (diffGrit >= gapThreshold) {
      gritGapKey = "perseverance_dominan";
    } else if (diffGrit <= -gapThreshold) {
      gritGapKey = "consistency_dominan";
    } else if (avgGritDim >= 61) {
      gritGapKey = "seimbang_tinggi";
    } else if (avgGritDim <= 40) {
      gritGapKey = "seimbang_rendah";
    }

    const internalGritData = (gapBank.internal_grit && gapBank.internal_grit[gritGapKey]) || {
      judul_pola: "-",
      tag_status: "-",
      analisis_dinamika: "-",
      strategi_penyeimbang: "-"
    };

    // 6B. Dinamika Internal Mindset (Belief vs Response)
    const diffMindset = pctBelief - pctResponse;
    const avgMindsetDim = (pctBelief + pctResponse) / 2;
    let mindsetGapKey = "seimbang_sedang";
    if (diffMindset >= gapThreshold) {
      mindsetGapKey = "belief_dominan";
    } else if (diffMindset <= -gapThreshold) {
      mindsetGapKey = "response_dominan";
    } else if (avgMindsetDim >= 61) {
      mindsetGapKey = "seimbang_tinggi";
    } else if (avgMindsetDim <= 40) {
      mindsetGapKey = "seimbang_rendah";
    }

    const internalMindsetData = (gapBank.internal_mindset && gapBank.internal_mindset[mindsetGapKey]) || {
      judul_pola: "-",
      tag_status: "-",
      analisis_dinamika: "-",
      strategi_penyeimbang: "-"
    };

    // 6C. Sinkronisasi Antar Pilar (Grit Index vs Mindset Index)
    const diffPilar = safeGritIndex - safeMindsetIndex;
    const avgPilar = (safeGritIndex + safeMindsetIndex) / 2;
    let pilarGapKey = "selaras_sedang";
    if (diffPilar >= gapThreshold) {
      pilarGapKey = "grit_dominan";
    } else if (diffPilar <= -gapThreshold) {
      pilarGapKey = "mindset_dominan";
    } else if (avgPilar >= 61) {
      pilarGapKey = "selaras_tinggi";
    } else if (avgPilar <= 40) {
      pilarGapKey = "selaras_rendah";
    }

    const sinkronisasiPilarData = (gapBank.sinkronisasi_pilar && gapBank.sinkronisasi_pilar[pilarGapKey]) || {
      judul_pola: "-",
      tag_status: "-",
      analisis_dinamika: "-",
      strategi_penyeimbang: "-"
    };

    const gapAnalysis = {
      threshold: gapThreshold,
      internalGrit: {
        kode: gritGapKey,
        isGapDetected: Math.abs(diffGrit) >= gapThreshold,
        selisih: Math.abs(diffGrit),
        labelA: "Consistency of Interest",
        skorA: pctConsistency,
        labelB: "Perseverance of Effort",
        skorB: pctPerseverance,
        ...internalGritData
      },
      internalMindset: {
        kode: mindsetGapKey,
        isGapDetected: Math.abs(diffMindset) >= gapThreshold,
        selisih: Math.abs(diffMindset),
        labelA: "Belief in Malleability",
        skorA: pctBelief,
        labelB: "Response to Challenge",
        skorB: pctResponse,
        ...internalMindsetData
      },
      sinkronisasiPilar: {
        kode: pilarGapKey,
        isGapDetected: Math.abs(diffPilar) >= gapThreshold,
        selisih: Math.abs(diffPilar),
        labelA: "Grit Index",
        skorA: safeGritIndex,
        labelB: "Growth Mindset Index",
        skorB: safeMindsetIndex,
        ...sinkronisasiPilarData
      }
    };

    // =========================================================================
    // 7. DETEKSI TIPOLOGI KOMBINASI (FIX CELAH SKOR 61%-64%)
    //    Batas Rapat: Grit >= 61 (High/Exceptional) vs <= 60 (Moderate/Low)
    //                 Mindset RS >= 51 (Growth) vs <= 50 (Fixed)
    // =========================================================================
    const comboRules = Array.isArray(safeRubrik.matriks_tipologi_kombinasi) ? safeRubrik.matriks_tipologi_kombinasi : [];
    let targetKodePola = "DEFENSIVE_STAGNATOR";
    let fallbackNameKey = "Defensive Stagnator";

    if (safeGritIndex >= 61 && rsMindset >= 51) {
      targetKodePola = "RESILIENT_MASTER";
      fallbackNameKey = "Resilient Master";
    } else if (safeGritIndex >= 61 && rsMindset <= 50) {
      targetKodePola = "FRAGILE_PERFECTIONIST";
      fallbackNameKey = "Fragile Perfectionist";
    } else if (safeGritIndex <= 60 && rsMindset >= 51) {
      targetKodePola = "IDLE_IDEALIST";
      fallbackNameKey = "Idle Idealist";
    }

    const rawCombo = comboRules.find(r => r.kode_pola === targetKodePola)
      || comboRules.find(r => (r.nama_pola || "").includes(fallbackNameKey))
      || null;

    const matchedCombo = rawCombo ? {
      kode_pola: rawCombo.kode_pola || targetKodePola,
      nama_pola: rawCombo.nama_pola || "-",
      subjudul_arketipe: rawCombo.subjudul_arketipe || "-",
      kriteria: rawCombo.kriteria || "-",
      ringkasan_eksekutif_template: rawCombo.ringkasan_eksekutif_template || "",
      analisis_klinis: rawCombo.analisis_klinis || "-",
      kekuatan_inti: Array.isArray(rawCombo.kekuatan_inti) ? rawCombo.kekuatan_inti : [],
      blind_spot: Array.isArray(rawCombo.blind_spot) ? rawCombo.blind_spot : [],
      respons_tekanan: rawCombo.respons_tekanan || "-",
      ekosistem_kerja: rawCombo.ekosistem_kerja || { ideal: "-", menguras_energi: "-" },
      rekomendasi_perkembangan: rawCombo.rekomendasi_perkembangan || "-",
      action_plan_30_hari: Array.isArray(rawCombo.action_plan_30_hari) ? rawCombo.action_plan_30_hari : [],
      pertanyaan_refleksi: Array.isArray(rawCombo.pertanyaan_refleksi) ? rawCombo.pertanyaan_refleksi : [],
      panduan_coaching: rawCombo.panduan_coaching || null
    } : null;

    // =========================================================================
    // 8. RAKIT EXECUTIVE BRIEF PERSONAL & PANDUAN COACHING DINAMIS
    // =========================================================================
    const participantName = (userSession && userSession.nama_lengkap && userSession.nama_lengkap.trim() !== "")
      ? userSession.nama_lengkap.trim()
      : "Peserta";

    const executiveBrief = this.buildExecutiveBrief(
      matchedCombo ? matchedCombo.ringkasan_eksekutif_template : "",
      {
        nama: participantName,
        grit: safeGritIndex,
        mindset: safeMindsetIndex,
        kekuatan: `${topDim.judul_dimensi} (${topDim.percentage}%)`,
        prioritas: `${bottomDim.judul_dimensi} (${bottomDim.percentage}%)`
      }
    );

    const coachingDinamis = (matchedCombo && matchedCombo.panduan_coaching)
      ? matchedCombo.panduan_coaching
      : null;

    const coachingUmum = safeRubrik.panduan_pengembangan_dan_coaching || {
      untuk_individu: { fokus_grit: "-", fokus_mindset: "-" },
      untuk_atasan_pembimbing: { pujian_berbasis_proses: "-", pembinaan_kritik: "-" },
      untuk_organisasi_hr: { budaya_agile: "-", seleksi_talenta: "-" }
    };

    // =========================================================================
    // 9. METADATA PSIKOLOG & ETIKA ASESMEN
    // =========================================================================
    const psikolog = safeRubrik.psikolog_penanggung_jawab || {
      nama: "Tim Asesmen APACA",
      sipp: "-"
    };

    const meta = {
      kode_tes: safeRubrik.kode_tes || "KU1",
      nama_tes: safeRubrik.nama_tes || "APACA Grit & Growth Mindset Inventory (AGMI)",
      versi_rubrik: safeRubrik.versi_rubrik || "2.0-Premium",
      informasi_umum: safeRubrik.informasi_umum || "-",
      psikolog: {
        nama: psikolog.nama || "Tim Asesmen APACA",
        sipp: psikolog.sipp || "-"
      },
      etika: {
        sifat_dinamis_hasil: metEtika.sifat_dinamis_hasil || "-",
        rekomendasi_reasesmen: metEtika.rekomendasi_reasesmen || "-",
        catatan_penggunaan: metEtika.catatan_penggunaan || "-"
      }
    };

    return {
      isInvalid: false,
      validityInfo: validityInfo,
      executiveBrief: executiveBrief,
      rsGrit: rsGrit,
      gritIndex: safeGritIndex,
      gritNorm: matchedGritNorm,
      rsMindset: rsMindset,
      mindsetIndex: safeMindsetIndex,
      mindsetNorm: matchedMindsetNorm,
      dimensionScores: dimensionScores,
      dimensionRows: dimensionRows,
      strengthAndPriority: strengthAndPriority,
      gapAnalysis: gapAnalysis,
      matchedCombo: matchedCombo,
      coachingDinamis: coachingDinamis,
      coachingUmum: coachingUmum,
      meta: meta
    };
  },

  /**
   * Merakit paragraf Executive Brief dari template rubrik.json
   */
  buildExecutiveBrief(template, params) {
    if (!template) {
      return `Halo ${params.nama}, profil AGMI Anda mencatat Indeks Grit ${params.grit}% dan Growth Mindset ${params.mindset}%. Modal terkuat Anda berada pada ${params.kekuatan}, sedangkan titik ungkit utama berada pada ${params.prioritas}.`;
    }
    return template
      .replace(/\{nama\}/g, params.nama)
      .replace(/\{grit\}/g, String(params.grit))
      .replace(/\{mindset\}/g, String(params.mindset))
      .replace(/\{kekuatan\}/g, params.kekuatan)
      .replace(/\{prioritas\}/g, params.prioritas);
  },

  /**
   * Menjaga rentang persentase tetap valid pada 0 - 100
   */
  _clampPercent(val) {
    return Math.max(0, Math.min(100, val));
  },

  /**
   * Mengirimkan Hasil Rekap KU1 ke Google Apps Script (tetap kompatibel dengan skema sheet)
   */
  async sendRekapToGAS(answers, userSession, evaluationResult) {
    if (!evaluationResult || evaluationResult.isInvalid) return;

    const session = userSession || {};
    const dimStr = Object.entries(evaluationResult.dimensionScores || {})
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
      kode_akses: session.kode_akses || session.kode_kegiatan || "-",
      nama_lengkap: session.nama_lengkap || "-",
      asal_instansi: session.asal_instansi || "Sekolah / Kampus",
      daerah: `${session.asal_kabupaten || ''}, ${session.asal_provinsi || ''}`.replace(/^,\s*|\s*,\s*$/g, '') || session.asal_daerah || "Umum",
      kode_modul: "KU1",
      skor_mentah: `Grit: ${evaluationResult.gritIndex}% (${evaluationResult.gritNorm.kategori}) | Growth: ${evaluationResult.mindsetIndex}% (${evaluationResult.mindsetNorm.tipologi})`,
      standard_score: `Profil Dimensi: (${dimStr})`,
      kategori_hasil: `Tipologi: ${evaluationResult.matchedCombo ? evaluationResult.matchedCombo.nama_pola : 'Kombinasi Standard'}`,
      raw_answers: JSON.stringify(answers || {})
    };

    try {
      fetch(REKAP_GAS_ENDPOINT, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      console.log("Sistem Rekap KU1: Data AGMI v2.0 berhasil terkirim.");
    } catch (error) {
      console.error("Sistem Rekap Error KU1:", error);
    }
  }
};
