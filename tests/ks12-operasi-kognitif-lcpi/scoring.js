/* ==========================================================================
   PATS PORTAL - SCORING ENGINE KS12: APACA Learning Cognitive Process Inventory (LCPI)
   Versi: 2.0-Comprehensive (Sinkron Penuh dengan rubrik.json v2.0)
   Modul Penilaian, Ekstraktor Diagnostik & Automated Rekap System
   ========================================================================== */

const REKAP_GAS_ENDPOINT = "https://script.google.com/macros/s/AKfycbxMq4NjUbe0YCiYRrMXG4TvztEi8B7xpc04Te3JNNV7BBnQSCMFD1CgB0lRBUFDINWY/exec";

const KS12_Scoring = {
  /**
   * Helper: Memetakan persentase skor (0-100) ke 4 level dimensi resmi rubrik.json v2.0
   */
  _getDimensionLevelMeta(pct) {
    if (pct >= 81) {
      return {
        rubrikKey: "Sangat Optimal (81% - 100%)",
        shortLabel: "Sangat Optimal",
        tier: "optimal",
        color: "#059669",
        badgeClass: "badge-advanced"
      };
    }
    if (pct >= 61) {
      return {
        rubrikKey: "Efisien (61% - 80%)",
        shortLabel: "Efisien",
        tier: "efisien",
        color: "#0284c7",
        badgeClass: "badge-proficient"
      };
    }
    if (pct >= 41) {
      return {
        rubrikKey: "Berkembang (41% - 60%)",
        shortLabel: "Berkembang",
        tier: "berkembang",
        color: "#d97706",
        badgeClass: "badge-developing"
      };
    }
    return {
      rubrikKey: "Perlu Penguatan (0% - 40%)",
      shortLabel: "Perlu Penguatan",
      tier: "perlu_penguatan",
      color: "#dc2626",
      badgeClass: "badge-impaired"
    };
  },

  /**
   * Evaluasi Komprehensif LCPI (Bagian 0 s.d. Bagian VIII)
   */
  evaluate(answers, soalData, rubrikData) {
    const safeAnswers = answers && typeof answers === "object" ? answers : {};
    const safeRubrik = rubrikData && typeof rubrikData === "object" ? rubrikData : {};
    const answerValues = Object.values(safeAnswers)
      .map(v => Number(v))
      .filter(v => !Number.isNaN(v) && v >= 1 && v <= 4);

    const totalAnswered = answerValues.length;
    const validitasRubrik = safeRubrik.validitas_pengerjaan || {};

    // =========================================================================
    // 0. VALIDITAS PENGERJAAN & GAYA RESPON (BAGIAN 0)
    // =========================================================================
    if (totalAnswered === 0) {
      return {
        isInvalid: true,
        invalidReason: "empty_answers",
        message: "Data jawaban asesmen KS12 tidak ditemukan. Silakan kerjakan asesmen terlebih dahulu melalui portal."
      };
    }

    const uniqueAnswers = new Set(answerValues);
    if (totalAnswered >= 108 && uniqueAnswers.size === 1) {
      const invalidMeta = validitasRubrik.tidak_valid_seragam || {};
      return {
        isInvalid: true,
        invalidReason: "inattentive_responding",
        validitasInfo: invalidMeta,
        message: invalidMeta.deskripsi || "Flag: INVALID - INATTENTIVE RESPONDING (Jawaban terdeteksi seragam pada seluruh 108 butir soal)."
      };
    }

    const extremeCount = answerValues.filter(v => v === 1 || v === 4).length;
    const centralCount = answerValues.filter(v => v === 2 || v === 3).length;
    const extremePct = Math.round((extremeCount / totalAnswered) * 100);
    const centralPct = Math.round((centralCount / totalAnswered) * 100);

    let validitasKey = "valid_optimal";
    if (extremePct >= 80) {
      validitasKey = "cenderung_ekstrem";
    } else if (centralPct >= 80) {
      validitasKey = "cenderung_tengah";
    }

    const validitasPengerjaan = {
      key: validitasKey,
      totalAnswered: totalAnswered,
      extremePct: extremePct,
      centralPct: centralPct,
      status: (validitasRubrik[validitasKey] && validitasRubrik[validitasKey].status) || "VALID & LAYAK INTERPRETASI PENUH",
      badgeClass: (validitasRubrik[validitasKey] && validitasRubrik[validitasKey].badge_class) || "badge-advanced",
      deskripsi: (validitasRubrik[validitasKey] && validitasRubrik[validitasKey].deskripsi) || "-"
    };

    // =========================================================================
    // 1. AKUMULASI SKOR MENTAH & PERSENTASE 9 DIMENSI (BAGIAN V)
    // =========================================================================
    const mainDimensions = [
      "Attention",
      "Encoding",
      "Working Memory",
      "Comprehension",
      "Elaboration",
      "Reasoning",
      "Critical Thinking",
      "Transfer",
      "Creativity"
    ];

    const rawScores = {};
    const itemCounts = {};

    mainDimensions.forEach(dim => {
      rawScores[dim] = 0;
      itemCounts[dim] = 0;
    });

    if (soalData && Array.isArray(soalData.questions)) {
      soalData.questions.forEach(q => {
        const val = Number(safeAnswers[q.id]) || 1;
        const dimKey = q.dimensi;

        if (rawScores[dimKey] !== undefined) {
          rawScores[dimKey] += val;
          itemCounts[dimKey] += 1;
        }
      });
    }

    const dimensionPercentages = {};
    const dimensionLevels = {};
    const dimensionRows = [];
    let totalPercentageSum = 0;

    const dimRubrik = safeRubrik.rubrik_dimensi || {};

    mainDimensions.forEach(dimKey => {
      const count = itemCounts[dimKey] || 12;
      const minScore = count * 1;
      const maxScore = count * 4;
      const range = maxScore - minScore;
      const rs = rawScores[dimKey] > 0 ? rawScores[dimKey] : minScore;

      const pct = range > 0 ? Math.round(((rs - minScore) / range) * 100) : 0;
      const safePct = Math.max(0, Math.min(100, pct));

      dimensionPercentages[dimKey] = safePct;
      totalPercentageSum += safePct;

      const levelMeta = this._getDimensionLevelMeta(safePct);
      dimensionLevels[dimKey] = levelMeta.rubrikKey;

      const dimInfo = dimRubrik[dimKey] || {};
      const dimAnalisis = (dimInfo.analisis_tingkat_skor && dimInfo.analisis_tingkat_skor[levelMeta.rubrikKey])
        ? dimInfo.analisis_tingkat_skor[levelMeta.rubrikKey]
        : {};

      dimensionRows.push({
        dimensi: dimKey,
        judul_dimensi: dimInfo.judul_dimensi || dimKey,
        fase: dimInfo.fase || "",
        deskripsi_umum: dimInfo.deskripsi_umum || "-",
        latihan_mingguan_30_hari: dimInfo.latihan_mingguan_30_hari || "-",
        rs: rs,
        maxRs: maxScore,
        percentage: safePct,
        level: levelMeta.rubrikKey,
        shortLevel: levelMeta.shortLabel,
        tier: levelMeta.tier,
        color: levelMeta.color,
        badgeClass: levelMeta.badgeClass,
        kondisi: dimAnalisis.kondisi || "-",
        operasi_mental: dimAnalisis.operasi_mental || "-",
        ciri_keseharian: dimAnalisis.ciri_keseharian || "-",
        dampak_akademik: dimAnalisis.dampak_akademik || "-",
        mitigasi_kognitif: dimAnalisis.mitigasi_kognitif || "-"
      });
    });

    // =========================================================================
    // 2. SKOR GLOBAL CPI & NORMA KATEGORISASI (BAGIAN I)
    // =========================================================================
    const cpiIndex = Math.round(totalPercentageSum / mainDimensions.length);
    const globalNorms = Array.isArray(safeRubrik.norma_kategorisasi_global)
      ? safeRubrik.norma_kategorisasi_global
      : [];

    let normRangeKey = "41% - 60%";
    if (cpiIndex >= 81) normRangeKey = "81% - 100%";
    else if (cpiIndex >= 61) normRangeKey = "61% - 80%";
    else if (cpiIndex >= 41) normRangeKey = "41% - 60%";
    else if (cpiIndex >= 21) normRangeKey = "21% - 40%";
    else normRangeKey = "0% - 20%";

    const matchedNorm = globalNorms.find(n => n.rentang_skor_persen === normRangeKey) || {
      rentang_skor_persen: normRangeKey,
      t_score: "-",
      kategori: "Moderat (Developing)",
      label_status: "BERKEMBANG",
      deskripsi_kondisi: "-",
      dampak_akademik: "-",
      tindakan_lanjutan: "-"
    };

    // =========================================================================
    // 3. ANALISIS KESEIMBANGAN PROFIL / SCATTER INDEX (BAGIAN I)
    // =========================================================================
    const allPcts = mainDimensions.map(d => dimensionPercentages[d]);
    const maxDimPct = Math.max(...allPcts);
    const minDimPct = Math.min(...allPcts);
    const scatterRange = maxDimPct - minDimPct;

    const meanPct = totalPercentageSum / mainDimensions.length;
    const variance = allPcts.reduce((acc, val) => acc + Math.pow(val - meanPct, 2), 0) / mainDimensions.length;
    const stdDev = Math.round(Math.sqrt(variance) * 10) / 10;

    let balanceKey = "bergelombang";
    if (scatterRange <= 20) balanceKey = "merata";
    else if (scatterRange >= 35) balanceKey = "asimetris_tajam";

    const balanceRubrik = (safeRubrik.analisis_keseimbangan_profil && safeRubrik.analisis_keseimbangan_profil[balanceKey])
      ? safeRubrik.analisis_keseimbangan_profil[balanceKey]
      : {};

    const profileBalance = {
      key: balanceKey,
      maxScore: maxDimPct,
      minScore: minDimPct,
      scatterRange: scatterRange,
      stdDev: stdDev,
      label: balanceRubrik.label || "-",
      kriteria: balanceRubrik.kriteria || "-",
      deskripsi_klinis: balanceRubrik.deskripsi_klinis || "-",
      implikasi_belajar: balanceRubrik.implikasi_belajar || "-",
      saran_penanganan: balanceRubrik.saran_penanganan || "-"
    };

    // =========================================================================
    // 4. ARKETIPE PEMROSESAN KOGNITIF DOMINAN (BAGIAN I)
    // =========================================================================
    const att = dimensionPercentages["Attention"];
    const enc = dimensionPercentages["Encoding"];
    const wm = dimensionPercentages["Working Memory"];
    const comp = dimensionPercentages["Comprehension"];
    const elab = dimensionPercentages["Elaboration"];
    const reas = dimensionPercentages["Reasoning"];
    const crit = dimensionPercentages["Critical Thinking"];
    const trans = dimensionPercentages["Transfer"];
    const crea = dimensionPercentages["Creativity"];

    let archetypeKey = "balanced_generalist";

    if (cpiIndex <= 40) {
      archetypeKey = "developing_explorer";
    } else if (scatterRange <= 15 && cpiIndex >= 55) {
      archetypeKey = "balanced_generalist";
    } else {
      const archetypeScores = [
        { key: "conceptual_architect", score: (enc * 0.45) + (comp * 0.45) + (elab * 0.10) },
        { key: "analytical_strategist", score: (reas * 0.50) + (crit * 0.50) },
        { key: "creative_synthesizer", score: (crea * 0.50) + (elab * 0.50) },
        { key: "agile_problem_solver", score: (trans * 0.50) + (wm * 0.50) },
        { key: "methodical_processor", score: (att * 0.45) + (wm * 0.35) + (enc * 0.20) }
      ];
      archetypeScores.sort((a, b) => b.score - a.score);
      archetypeKey = archetypeScores[0].key;
    }

    const archetypeData = (safeRubrik.arketipe_kognitif && safeRubrik.arketipe_kognitif[archetypeKey])
      ? safeRubrik.arketipe_kognitif[archetypeKey]
      : {};

    const cognitiveArchetype = {
      key: archetypeKey,
      nama_arketipe: archetypeData.nama_arketipe || "-",
      julukan: archetypeData.julukan || "-",
      cara_kerja_alami: archetypeData.cara_kerja_alami || "-",
      keunggulan_utama: Array.isArray(archetypeData.keunggulan_utama) ? archetypeData.keunggulan_utama : [],
      titik_rawan: Array.isArray(archetypeData.titik_rawan) ? archetypeData.titik_rawan : [],
      kondisi_belajar_ideal: archetypeData.kondisi_belajar_ideal || "-"
    };

    // =========================================================================
    // 5. BEDAH 3 FASE ALUR PEMROSESAN KOGNITIF (BAGIAN II)
    // =========================================================================
    const faseRubrik = safeRubrik.fase_kognitif || {};
    const phaseDefinitions = [
      { id: "akuisisi_input", dims: ["Attention", "Encoding", "Working Memory"] },
      { id: "integrasi_proses", dims: ["Comprehension", "Elaboration", "Reasoning"] },
      { id: "aplikasi_output", dims: ["Critical Thinking", "Transfer", "Creativity"] }
    ];

    const cognitivePhases = phaseDefinitions.map(pDef => {
      const sum = pDef.dims.reduce((acc, d) => acc + (dimensionPercentages[d] || 0), 0);
      const avg = Math.round(sum / pDef.dims.length);
      const meta = this._getDimensionLevelMeta(avg);
      const rFase = faseRubrik[pDef.id] || {};
      const interpMap = rFase.interpretasi || {};

      return {
        id: pDef.id,
        nama_fase: rFase.nama_fase || pDef.id,
        dimensi_terkait: rFase.dimensi_terkait || pDef.dims,
        fungsi_utama: rFase.fungsi_utama || "-",
        percentage: avg,
        tier: meta.tier,
        shortLabel: meta.shortLabel,
        color: meta.color,
        interpretasi: interpMap[meta.tier] || "-",
        pesan_dominan: rFase.pesan_dominan || "-",
        pesan_bocor: rFase.pesan_bocor || "-"
      };
    });

    const sortedPhasesDesc = [...cognitivePhases].sort((a, b) => b.percentage - a.percentage);
    const strongestPhase = sortedPhasesDesc[0];
    const weakestPhase = sortedPhasesDesc[sortedPhasesDesc.length - 1];
    const phaseGap = strongestPhase.percentage - weakestPhase.percentage;

    const phaseMap = {};
    cognitivePhases.forEach(p => { phaseMap[p.id] = p; });

    // =========================================================================
    // 6. TOP 2 KEKUATAN, TOP 2 AREA PRIORITAS & DINAMIKA KOMPENSASI (BAGIAN III)
    // =========================================================================
    const sortedDimsDesc = [...dimensionRows].sort((a, b) => {
      if (b.percentage !== a.percentage) return b.percentage - a.percentage;
      return b.rs - a.rs;
    });

    const sortedDimsAsc = [...dimensionRows].sort((a, b) => {
      if (a.percentage !== b.percentage) return a.percentage - b.percentage;
      return a.rs - b.rs;
    });

    const topStrengths = sortedDimsDesc.slice(0, 2);
    const priorityAreas = sortedDimsAsc.slice(0, 2);
    const bottomThreeDims = sortedDimsAsc.slice(0, 3);

    // Dinamika Kompensasi (7 pola di rubrik.json)
    const pInput = phaseMap["akuisisi_input"].percentage;
    const pIntegrasi = phaseMap["integrasi_proses"].percentage;
    const pOutput = phaseMap["aplikasi_output"].percentage;

    let compKey = "balanced_strong";
    if (cpiIndex <= 45 && phaseGap < 15) {
      compKey = "global_developing";
    } else if (phaseGap < 12 && cpiIndex >= 60) {
      compKey = "balanced_strong";
    } else if (phaseGap < 12 && cpiIndex < 60) {
      compKey = "global_developing";
    } else {
      const hi = strongestPhase.id;
      const lo = weakestPhase.id;

      if (hi === "integrasi_proses" && lo === "akuisisi_input") compKey = "high_integrasi_low_input";
      else if (hi === "aplikasi_output" && lo === "akuisisi_input") compKey = "high_output_low_input";
      else if (hi === "akuisisi_input" && lo === "integrasi_proses") compKey = "high_input_low_integrasi";
      else if (hi === "akuisisi_input" && lo === "aplikasi_output") compKey = "high_input_low_output";
      else if (hi === "integrasi_proses" && lo === "aplikasi_output") compKey = "high_integrasi_low_output";
      else if (hi === "aplikasi_output" && lo === "integrasi_proses") {
        // Output lebih tinggi dari Integrasi: evaluasi apakah Input juga tertinggal
        compKey = (pOutput - pInput >= 12) ? "high_output_low_input" : "high_input_low_integrasi";
      } else {
        compKey = cpiIndex >= 60 ? "balanced_strong" : "global_developing";
      }
    }

    const compRubrik = (safeRubrik.dinamika_kompensasi && safeRubrik.dinamika_kompensasi[compKey])
      ? safeRubrik.dinamika_kompensasi[compKey]
      : {};

    const compensationDynamics = {
      key: compKey,
      judul: compRubrik.judul || "-",
      narasi: compRubrik.narasi || "-"
    };

    // =========================================================================
    // 7. DETEKSI 8 POLA COGNITIVE BOTTLENECK BERBASIS AMBANG + GAP (BAGIAN IV)
    // =========================================================================
    const bottleneckList = Array.isArray(safeRubrik.analisis_cognitive_bottleneck)
      ? safeRubrik.analisis_cognitive_bottleneck
      : [];
    const findBottleneck = (id) => bottleneckList.find(b => b.id === id);

    const detectedBottlenecks = [];
    const lowDimCount = allPcts.filter(p => p <= 40).length;

    // Pola 8 (Prioritas Utama): Global Cognitive Overload
    if (cpiIndex <= 40 || lowDimCount >= 5) {
      const item = findBottleneck("global_cognitive_fatigue");
      if (item) detectedBottlenecks.push(item);
    }

    // Pola 1: Working Memory Overload
    if (wm <= 45 && (comp >= 65 || reas >= 65 || (Math.max(comp, reas) - wm >= 28))) {
      const item = findBottleneck("working_memory_overload");
      if (item) detectedBottlenecks.push(item);
    }

    // Pola 2: Encoding Deficit with High Attention
    if (enc <= 45 && (att >= 65 || (att - enc >= 28))) {
      const item = findBottleneck("encoding_deficit_high_attention");
      if (item) detectedBottlenecks.push(item);
    }

    // Pola 3: Low Transfer Agility
    if (trans <= 45 && (comp >= 65 || (comp - trans >= 28))) {
      const item = findBottleneck("low_transfer_agility");
      if (item) detectedBottlenecks.push(item);
    }

    // Pola 4: Critical Thinking Disconnect
    if (crit <= 45 && (reas >= 65 || (reas - crit >= 28))) {
      const item = findBottleneck("critical_thinking_disconnect");
      if (item) detectedBottlenecks.push(item);
    }

    // Pola 5: Creative-Execution Gap
    const minExec = Math.min(att, wm);
    if (minExec <= 45 && (crea >= 65 || (crea - minExec >= 28))) {
      const item = findBottleneck("creative_execution_gap");
      if (item) detectedBottlenecks.push(item);
    }

    // Pola 6: Surface Memorizer Trap
    const maxInputBasic = Math.max(att, enc);
    const minDeepMeaning = Math.min(comp, elab);
    if (minDeepMeaning <= 45 && maxInputBasic >= 55 && (maxInputBasic - minDeepMeaning >= 25)) {
      const item = findBottleneck("surface_memorizer_trap");
      if (item) detectedBottlenecks.push(item);
    }

    // Pola 7: Analytical Rigidity
    if (reas >= 65 && crit >= 65 && crea <= 45) {
      const item = findBottleneck("analytical_paralysis");
      if (item) detectedBottlenecks.push(item);
    }

    const statusBebasBottleneck = safeRubrik.status_bebas_bottleneck || {
      judul: "Alur Pemrosesan Kognitif Bebas Sumbatan Kritis",
      deskripsi: "Tidak terdeteksi penyumbatan fungsional kritis antar dimensi."
    };

    // =========================================================================
    // 8. TRANSLASI DUNIA NYATA: PETA MAPEL, BLUEPRINT BELAJAR, TAKTIK UJIAN (BAGIAN VI)
    // =========================================================================
    const translasiRubrik = safeRubrik.translasi_dunia_nyata || {};
    const mapelList = Array.isArray(translasiRubrik.kelompok_mapel) ? translasiRubrik.kelompok_mapel : [];

    const subjectReadiness = mapelList.map(m => {
      const dims = Array.isArray(m.dimensi_penopang) ? m.dimensi_penopang : [];
      const avg = dims.length > 0
        ? Math.round(dims.reduce((acc, d) => acc + (dimensionPercentages[d] || 0), 0) / dims.length)
        : cpiIndex;

      let zonaKey = "zona_stabil";
      let badgeClass = "badge-developing";
      let color = "#d97706";

      if (avg >= 68) {
        zonaKey = "zona_unggul";
        badgeClass = "badge-advanced";
        color = "#059669";
      } else if (avg < 46) {
        zonaKey = "zona_strategi_khusus";
        badgeClass = "badge-impaired";
        color = "#dc2626";
      }

      const zonaInfo = (m.zona && m.zona[zonaKey]) ? m.zona[zonaKey] : {};

      return {
        id: m.id,
        nama: m.nama,
        contoh_mapel: m.contoh_mapel,
        dimensi_penopang: dims,
        score: avg,
        zonaKey: zonaKey,
        badgeClass: badgeClass,
        color: color,
        status: zonaInfo.status || "-",
        prediksi_performa: zonaInfo.prediksi_performa || "-",
        strategi_mapel: zonaInfo.strategi_mapel || "-"
      };
    });

    // Blueprint Belajar Personal
    const bpRubrik = translasiRubrik.blueprint_belajar || {};
    const avgAttWm = Math.round((att + wm) / 2);
    const minAttWm = Math.min(att, wm);

    let durasiKey = "moderat";
    if (minAttWm <= 40 || avgAttWm <= 48) durasiKey = "mikro";
    else if (avgAttWm >= 72 && minAttWm >= 60) durasiKey = "mendalam";

    let catatanKey = "mind_map_logic";
    const bottomTwoKeys = priorityAreas.map(d => d.dimensi);
    if (enc <= 50 || bottomTwoKeys.includes("Encoding")) {
      catatanKey = "dual_coding";
    } else if (comp <= 55 || bottomTwoKeys.includes("Comprehension")) {
      catatanKey = "cornell_active";
    }

    const durasiInfo = (bpRubrik.durasi_fokus && bpRubrik.durasi_fokus[durasiKey]) ? bpRubrik.durasi_fokus[durasiKey] : {};
    const catatanInfo = (bpRubrik.metode_catatan && bpRubrik.metode_catatan[catatanKey]) ? bpRubrik.metode_catatan[catatanKey] : {};
    const urutanText = (bpRubrik.urutan_belajar && bpRubrik.urutan_belajar[weakestPhase.id]) ? bpRubrik.urutan_belajar[weakestPhase.id] : "-";

    const studyBlueprint = {
      durasiKey: durasiKey,
      durasiFokus: {
        label: durasiInfo.label || "-",
        alasan: durasiInfo.alasan || "-"
      },
      catatanKey: catatanKey,
      metodeCatatan: {
        label: catatanInfo.label || "-",
        panduan: catatanInfo.panduan || "-"
      },
      urutanBelajar: urutanText,
      targetFase: weakestPhase.nama_fase
    };

    // Taktik Ujian Khusus (Berdasarkan 3 Dimensi Terendah Peserta)
    const taktikMap = translasiRubrik.taktik_ujian || {};
    const examTactics = bottomThreeDims.map(dimRow => ({
      dimensi: dimRow.dimensi,
      judul_dimensi: dimRow.judul_dimensi,
      percentage: dimRow.percentage,
      taktik: taktikMap[dimRow.dimensi] || "-"
    }));

    // =========================================================================
    // 9. MANAJEMEN BEBAN KOGNITIF ADAPTIF, ROADMAP 30 HARI & REFRAMING (BAGIAN VII)
    // =========================================================================
    const cogLoadRubrik = safeRubrik.manajemen_beban_kognitif_adaptif || {};
    const faseLoadData = (cogLoadRubrik.berdasarkan_fase_terlemah && cogLoadRubrik.berdasarkan_fase_terlemah[weakestPhase.id])
      ? cogLoadRubrik.berdasarkan_fase_terlemah[weakestPhase.id]
      : {};

    const adaptiveCognitiveLoad = {
      prinsip_dasar: cogLoadRubrik.prinsip_dasar || "",
      fase_prioritas: weakestPhase.nama_fase,
      fokus_utama: faseLoadData.fokus_utama || "-",
      panduan_belajar_mandiri: Array.isArray(faseLoadData.panduan_belajar_mandiri) ? faseLoadData.panduan_belajar_mandiri : [],
      panduan_guru_mentor: Array.isArray(faseLoadData.panduan_guru_mentor) ? faseLoadData.panduan_guru_mentor : [],
      panduan_orangtua: Array.isArray(faseLoadData.panduan_orangtua) ? faseLoadData.panduan_orangtua : []
    };

    // Roadmap 30 Hari Personal (4 Minggu)
    const roadmapRubrik = safeRubrik.kerangka_roadmap_30_hari || {};
    const prio1 = priorityAreas[0] || dimensionRows[0];
    const prio2 = priorityAreas[1] || dimensionRows[1];
    const strength1 = topStrengths[0] || dimensionRows[0];

    const roadmap30Days = {
      prinsip: roadmapRubrik.prinsip || "",
      weeks: [
        {
          minggu: "Minggu 1",
          judul: roadmapRubrik.minggu_1_judul || "Minggu 1 — Stabilisasi Lingkungan & Ritme Belajar",
          target: `Penyesuaian ritme pada ${weakestPhase.nama_fase}`,
          aksi: `Terapkan ${studyBlueprint.durasiFokus.label} dan gunakan metode catatan ${studyBlueprint.metodeCatatan.label}. ${adaptiveCognitiveLoad.panduan_belajar_mandiri[0] || ""}`
        },
        {
          minggu: "Minggu 2",
          judul: `${roadmapRubrik.minggu_2_judul || "Minggu 2 — Penguatan Area Prioritas #1"} (${prio1.dimensi})`,
          target: `Menaikkan kapasitas ${prio1.judul_dimensi} (saat ini ${prio1.percentage}%)`,
          aksi: prio1.latihan_mingguan_30_hari
        },
        {
          minggu: "Minggu 3",
          judul: `${roadmapRubrik.minggu_3_judul || "Minggu 3 — Penguatan Area Prioritas #2"} (${prio2.dimensi})`,
          target: `Menaikkan kapasitas ${prio2.judul_dimensi} (saat ini ${prio2.percentage}%)`,
          aksi: prio2.latihan_mingguan_30_hari
        },
        {
          minggu: "Minggu 4",
          judul: `${roadmapRubrik.minggu_4_judul || "Minggu 4 — Integrasi & Evaluasi Mandiri"}`,
          target: `Memanfaatkan Kekuatan Utama: ${strength1.judul_dimensi} (${strength1.percentage}%)`,
          aksi: roadmapRubrik.minggu_4_aksi || "-"
        }
      ]
    };

    // Panduan Komunikasi & Reframing (Pilih 3 paling relevan untuk 3 dimensi terendah)
    const reframingList = Array.isArray(safeRubrik.panduan_komunikasi_reframing)
      ? safeRubrik.panduan_komunikasi_reframing
      : [];

    const communicationReframing = bottomThreeDims
      .map(dimRow => {
        const match = reframingList.find(r => r.dimensi_terkait === dimRow.dimensi);
        if (!match) return null;
        return {
          dimensi_terkait: match.dimensi_terkait,
          judul_dimensi: dimRow.judul_dimensi,
          percentage: dimRow.percentage,
          hindari: match.hindari,
          ganti_dengan: match.ganti_dengan,
          alasan_psikologis: match.alasan_psikologis
        };
      })
      .filter(Boolean);

    // =========================================================================
    // 10. CATATAN ETIKA & PENANGGUNG JAWAB (BAGIAN VIII)
    // =========================================================================
    const catatanEtika = safeRubrik.catatan_etika_psikometris || {
      judul: "Catatan Etika Psikometris & Prinsip Neuroplastisitas",
      poin_penting: []
    };

    const psikologPenanggungJawab = safeRubrik.psikolog_penanggung_jawab || {
      nama: "Tim Asesmen APACA",
      sipp: "-"
    };

    return {
      isInvalid: false,
      informasiUmum: safeRubrik.informasi_umum || "",
      validitasPengerjaan: validitasPengerjaan,
      cpiIndex: cpiIndex,
      globalNorm: matchedNorm,
      cognitiveArchetype: cognitiveArchetype,
      profileBalance: profileBalance,
      cognitivePhases: cognitivePhases,
      strongestPhase: strongestPhase,
      weakestPhase: weakestPhase,
      phaseGap: phaseGap,
      topStrengths: topStrengths,
      priorityAreas: priorityAreas,
      compensationDynamics: compensationDynamics,
      rawScores: rawScores,
      dimensionPercentages: dimensionPercentages,
      dimensionLevels: dimensionLevels,
      dimensionRows: dimensionRows,
      detectedBottlenecks: detectedBottlenecks,
      statusBebasBottleneck: statusBebasBottleneck,
      subjectReadiness: subjectReadiness,
      studyBlueprint: studyBlueprint,
      examTactics: examTactics,
      adaptiveCognitiveLoad: adaptiveCognitiveLoad,
      roadmap30Days: roadmap30Days,
      communicationReframing: communicationReframing,
      catatanEtika: catatanEtika,
      psikologPenanggungJawab: psikologPenanggungJawab
    };
  },

  /**
   * Menyusun Payload dan Mengirimkan Hasil Rekap ke Google Sheets via GAS
   * Dilengkapi proteksi anti-duplikasi jika halaman laporan di-refresh.
   */
  async sendRekapToGAS(answers, userSession, evaluationResult) {
    if (!evaluationResult || evaluationResult.isInvalid) return;

    const kodeAkses = (userSession && (userSession.kode_akses || userSession.kode_kegiatan)) || "guest";
    const dedupKey = `pats_rekap_sent_KS12_${kodeAkses}_${evaluationResult.cpiIndex}`;

    try {
      if (sessionStorage.getItem(dedupKey) === "true") {
        console.log("Sistem Rekap KS12: Rekap untuk sesi ini sudah pernah terkirim, pengiriman ganda dibatalkan.");
        return;
      }
    } catch (e) {
      // Abaikan jika sessionStorage tidak tersedia
    }

    const dimStr = Object.entries(evaluationResult.dimensionPercentages)
      .map(([d, p]) => `${d}: ${p}%`)
      .join(" | ");

    const now = new Date();
    const formattedTimestamp = now.getFullYear() + "-" +
      String(now.getMonth() + 1).padStart(2, '0') + "-" +
      String(now.getDate()).padStart(2, '0') + " " +
      String(now.getHours()).padStart(2, '0') + ":" +
      String(now.getMinutes()).padStart(2, '0') + ":" +
      String(now.getSeconds()).padStart(2, '0');

    const bottleneckTag = evaluationResult.detectedBottlenecks.length > 0
      ? ` [BOTTLENECK: ${evaluationResult.detectedBottlenecks.length}]`
      : "";
    const arketipeNama = (evaluationResult.cognitiveArchetype && evaluationResult.cognitiveArchetype.nama_arketipe) || "-";

    const payload = {
      timestamp: formattedTimestamp,
      kode_akses: (userSession && (userSession.kode_akses || userSession.kode_kegiatan)) || "-",
      nama_lengkap: (userSession && userSession.nama_lengkap) || "-",
      asal_instansi: (userSession && userSession.asal_instansi) || "Sekolah / Perguruan Tinggi",
      daerah: `${(userSession && userSession.asal_kabupaten) || ''}, ${(userSession && userSession.asal_provinsi) || ''}`.replace(/^,\s*|\s*,\s*$/g, '') || "Umum",
      kode_modul: "KS12",
      skor_mentah: `CPI: ${evaluationResult.cpiIndex}%`,
      standard_score: dimStr,
      kategori_hasil: `${evaluationResult.globalNorm.kategori} | ${arketipeNama}${bottleneckTag}`,
      raw_answers: JSON.stringify(answers)
    };

    try {
      fetch(REKAP_GAS_ENDPOINT, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      try {
        sessionStorage.setItem(dedupKey, "true");
      } catch (e) {
        // Abaikan jika storage penuh
      }
      console.log("Sistem Rekap KS12: Data pengerjaan LCPI berhasil terkirim.");
    } catch (error) {
      console.error("Sistem Rekap Error KS12:", error);
    }
  }
};
