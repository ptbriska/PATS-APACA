/* ==========================================================================
   PATS PORTAL - SCORING ENGINE KU9: APACA Work Decision-Making & Judgment Test (WDJT)
   Modul Penilaian & Diagnostik Eksekutif 20 Skenario SJT Best-Worst (CDS & DCI %)
   Versi 2.0 - Terintegrasi penuh dengan rubrik.json v2.0
   ========================================================================== */

const REKAP_GAS_ENDPOINT = "https://script.google.com/macros/s/AKfycbxMq4NjUbe0YCiYRrMXG4TvztEi8B7xpc04Te3JNNV7BBnQSCMFD1CgB0lRBUFDINWY/exec";

const KU9_Scoring = {
  /**
   * Evaluasi Komprehensif Jawaban KU9:
   * 1. Skor Skenario (S_i = W_Best - W_Worst) & Audit per Skenario
   * 2. Akumulasi Skor Mentah (RS_total) dan DCI (%) Global serta 4 Dimensi
   * 3. Norma Kategorisasi Global & Executive Readiness Gate (DCI >= 75% & tanpa dimensi <= 50%)
   * 4. Dekomposisi Gaya Kognitif (Opportunity Capture vs. Risk Avoidance & Fatal Reversal)
   * 5. Analisis Keseimbangan Profil (Spread Gap) & Penentuan Arketipe Kepemimpinan
   * 6. Kurva Stabilitas Penalaran (Fase Awal, Tengah, Akhir) & Pemetaan IDP 70-20-10
   */
  evaluate(answers, soalData, rubrikData) {
    if (!soalData || !Array.isArray(soalData.questions)) {
      return { isInvalid: true, message: "Data soal KU9 tidak ditemukan atau format tidak valid." };
    }

    const rData = rubrikData || {};
    const dimMetaRubrik = rData.dimensi_utama || {};

    // Konfigurasi Dimensi & Pemetaan Item (prioritas dari rubrik.json, fallback ke pemetaan baku)
    const canonicalDimOrder = [
      "Kualitas_Decision_Making",
      "Delegasi_Efektif",
      "Skala_Prioritas",
      "Penanganan_Krisis"
    ];

    const defaultItemMap = {
      Kualitas_Decision_Making: [1, 5, 9, 13, 17],
      Delegasi_Efektif: [2, 6, 10, 14, 18],
      Skala_Prioritas: [3, 7, 11, 15, 19],
      Penanganan_Krisis: [4, 8, 12, 16, 20]
    };

    const defaultDimLabels = {
      Kualitas_Decision_Making: { kode: "QDM", nama: "Kualitas Decision Making (Decision Quality)" },
      Delegasi_Efektif: { kode: "DELE", nama: "Delegasi Efektif (Delegation & Empowerment)" },
      Skala_Prioritas: { kode: "PRIO", nama: "Skala Prioritas (Priority Setting & Resource Allocation)" },
      Penanganan_Krisis: { kode: "CRIS", nama: "Penanganan Krisis (Crisis Handling & Agility)" }
    };

    const itemToDimMap = {};
    canonicalDimOrder.forEach(dimKey => {
      const items = (dimMetaRubrik[dimKey] && Array.isArray(dimMetaRubrik[dimKey].sebaran_item))
        ? dimMetaRubrik[dimKey].sebaran_item
        : defaultItemMap[dimKey];
      items.forEach(itemId => {
        itemToDimMap[itemId] = dimKey;
      });
    });

    const dimRawScores = {
      Kualitas_Decision_Making: 0,
      Delegasi_Efektif: 0,
      Skala_Prioritas: 0,
      Penanganan_Krisis: 0
    };

    // Konstanta Batas Skor CDS (5 Skenario per Dimensi: RS_max = +20, RS_min = -20)
    const MAX_DIM_RS = 20.0;
    const MIN_DIM_RS = -20.0;
    const MAX_GLOBAL_RS = 80.0;
    const MIN_GLOBAL_RS = -80.0;

    const questionMap = new Map(soalData.questions.map(q => [Number(q.id), q]));
    let answeredCount = 0;
    let exactBestMatches = 0;
    let exactWorstAvoided = 0;
    let fatalReversalCount = 0;

    const scenarioLogs = [];

    // 1. Iterasi 20 Skenario SJT Best-Worst
    for (let i = 1; i <= 20; i++) {
      const qObj = questionMap.get(i);
      const userAns = answers ? (answers[i] || answers[`${i}`]) : null;

      if (userAns && userAns.best && userAns.worst && qObj && Array.isArray(qObj.options)) {
        if (userAns.best === userAns.worst) {
          return {
            isInvalid: true,
            message: `Flag: INVALID RESPONSE PROTOCOL pada Skenario ${i} (Opsi Best dan Worst tidak boleh memilih jawaban yang sama).`
          };
        }

        const optBest = qObj.options.find(o => o.code === userAns.best);
        const optWorst = qObj.options.find(o => o.code === userAns.worst);

        if (optBest && optWorst) {
          const weights = qObj.options.map(o => Number(o.weight || 0));
          const maxScenarioWeight = Math.max(...weights);
          const minScenarioWeight = Math.min(...weights);
          const maxPossibleScenarioScore = maxScenarioWeight - minScenarioWeight; // Umumnya 4.00
          const minPossibleScenarioScore = minScenarioWeight - maxScenarioWeight; // Umumnya -4.00

          const wBest = Number(optBest.weight || 0);
          const wWorst = Number(optWorst.weight || 0);

          // Formula S_i = W_Best - W_Worst
          const scenarioScore = wBest - wWorst;

          // Konversi keselarasan skenario tunggal ke skala 0 - 100%
          const scenarioSpan = maxPossibleScenarioScore - minPossibleScenarioScore || 8.0;
          const alignmentPct = Math.round(((scenarioScore - minPossibleScenarioScore) / scenarioSpan) * 100);

          // Deteksi Presisi Pilihan Best & Proteksi Pilihan Worst
          const isExactBest = wBest >= maxScenarioWeight - 0.01;
          const isExactWorst = wWorst <= minScenarioWeight + 0.01;
          const isFatalReversal = (wBest <= minScenarioWeight + 0.5) || (wWorst >= maxScenarioWeight - 0.5);

          if (isExactBest) exactBestMatches++;
          if (isExactWorst) exactWorstAvoided++;
          if (isFatalReversal) fatalReversalCount++;

          const dimKey = itemToDimMap[i] || "Kualitas_Decision_Making";
          const dimInfo = dimMetaRubrik[dimKey] || defaultDimLabels[dimKey];

          dimRawScores[dimKey] += scenarioScore;
          answeredCount++;

          // Ekstrak ringkasan konteks skenario tanpa membocorkan opsi jawaban
          const rawContext = qObj.title || qObj.judul || qObj.scenario || qObj.narasi || qObj.question || qObj.text || `Skenario Situasional #${i}`;
          const cleanContext = String(rawContext).replace(/\s+/g, " ").trim();
          const contextSnippet = cleanContext.length > 140 ? `${cleanContext.slice(0, 137)}...` : cleanContext;

          scenarioLogs.push({
            id: i,
            dimKey: dimKey,
            dimKode: dimInfo.kode || defaultDimLabels[dimKey].kode,
            dimNama: dimInfo.nama || defaultDimLabels[dimKey].nama,
            scenarioScore: Number(scenarioScore.toFixed(2)),
            maxPossibleScore: Number(maxPossibleScenarioScore.toFixed(2)),
            alignmentPct: alignmentPct,
            contextSnippet: contextSnippet,
            isExactBest: isExactBest,
            isExactWorst: isExactWorst,
            isFatalReversal: isFatalReversal
          });
        }
      }
    }

    // Validasi Pengerjaan Lengkap
    if (answeredCount < 20) {
      return {
        isInvalid: true,
        message: `Pengerjaan belum lengkap (${answeredCount}/20 skenario terisi lengkap Best & Worst). Silakan periksa kembali.`
      };
    }

    // 2. Kalkulasi Skor Mentah Total & DCI (%) Global serta per Dimensi
    const totalRawScore = Object.values(dimRawScores).reduce((sum, val) => sum + val, 0);
    const globalDCI = Math.round(((totalRawScore - MIN_GLOBAL_RS) / (MAX_GLOBAL_RS - MIN_GLOBAL_RS)) * 100);

    const dimDCI = {};
    canonicalDimOrder.forEach(key => {
      dimDCI[key] = Math.round(((dimRawScores[key] - MIN_DIM_RS) / (MAX_DIM_RS - MIN_DIM_RS)) * 100);
    });

    // 3. Pencocokan Norma Global Dinamis dari rubrik.json
    const normaList = Array.isArray(rData.norma_kategorisasi_dci) ? rData.norma_kategorisasi_dci : [];
    const matchedNorma = normaList.find(n => globalDCI >= n.min_dci && globalDCI <= n.max_dci) || {
      kode_level: globalDCI >= 86 ? "Sangat_Tinggi" : globalDCI >= 71 ? "Tinggi" : globalDCI >= 51 ? "Sedang" : globalDCI >= 36 ? "Rendah" : "Sangat_Rendah",
      rentang_dci: "-",
      kategori: "Sedang (Moderate / Developing)",
      badge_class: "pill-moderate",
      ringkasan_eksekutif: "Kapasitas pengambilan keputusan berada pada tahap transisi fungsional.",
      indikasi_kesiapan: "Pengambilan keputusan cukup memadai pada situasi rutin.",
      rekomendasi_manajerial: "DIREKOMENDASIKAN DENGAN CATATAN; perlu pendampingan mentor pada keputusan strategis.",
      profil_risiko_keputusan: "Moderat"
    };

    // 4. Evaluasi Executive Readiness Gate (DCI Global >= 75% & Tidak Ada Dimensi <= 50%)
    const metodeMeta = rData.metode_penilaian || {};
    const thresholdDCI = Number(metodeMeta.ambang_batas_manajerial_dci || 75);
    const thresholdMinDim = Number(metodeMeta.ambang_batas_minimum_dimensi || 51);

    const isGlobalPass = globalDCI >= thresholdDCI;
    const criticalDimensions = canonicalDimOrder
      .filter(k => dimDCI[k] < thresholdMinDim)
      .map(k => ({
        key: k,
        kode: (dimMetaRubrik[k] && dimMetaRubrik[k].kode) || defaultDimLabels[k].kode,
        nama: (dimMetaRubrik[k] && dimMetaRubrik[k].nama) || defaultDimLabels[k].nama,
        dci: dimDCI[k]
      }));

    const hasCriticalWeakness = criticalDimensions.length > 0;
    let gateStatusKey = "NOT_READY";
    if (isGlobalPass && !hasCriticalWeakness) gateStatusKey = "READY_PROMOTION";
    else if (isGlobalPass && hasCriticalWeakness) gateStatusKey = "CONDITIONAL_LOPSIDED";
    else if (!isGlobalPass && !hasCriticalWeakness) gateStatusKey = "DEVELOPING_BALANCED";

    const gateCatalog = (rData.executive_readiness_gate && rData.executive_readiness_gate.status) || {};
    const gateDetail = gateCatalog[gateStatusKey] || {
      label: gateStatusKey,
      warna: "#0f172a",
      bg: "#f8fafc",
      penjelasan: "-"
    };

    let diagnosticReason = "";
    if (gateStatusKey === "READY_PROMOTION") {
      diagnosticReason = `DCI Global (${globalDCI}%) melampaui ambang batas (${thresholdDCI}%) dan seluruh 4 dimensi berada di atas batas minimum (${thresholdMinDim}%).`;
    } else if (gateStatusKey === "CONDITIONAL_LOPSIDED") {
      const critNames = criticalDimensions.map(c => `${c.nama} (${c.dci}%)`).join(", ");
      diagnosticReason = `DCI Global (${globalDCI}%) sudah memenuhi syarat ≥ ${thresholdDCI}%, namun tertahan oleh titik kritis di bawah ${thresholdMinDim}% pada dimensi: ${critNames}.`;
    } else if (gateStatusKey === "DEVELOPING_BALANCED") {
      diagnosticReason = `Seluruh dimensi aman di atas ${thresholdMinDim}%, namun DCI Global (${globalDCI}%) masih terpaut ${thresholdDCI - globalDCI}% dari ambang batas kelayakan manajerial (${thresholdDCI}%).`;
    } else {
      const critNames = criticalDimensions.map(c => `${c.nama} (${c.dci}%)`).join(", ");
      diagnosticReason = `DCI Global (${globalDCI}%) masih di bawah ${thresholdDCI}% dan ditemukan dimensi kritis (< ${thresholdMinDim}%) pada: ${critNames}.`;
    }

    const readinessGate = {
      statusKey: gateStatusKey,
      kriteria_teks: (rData.executive_readiness_gate && rData.executive_readiness_gate.kriteria_teks) || "",
      label: gateDetail.label,
      warna: gateDetail.warna,
      bg: gateDetail.bg,
      penjelasan: gateDetail.penjelasan,
      isGlobalPass: isGlobalPass,
      thresholdDCI: thresholdDCI,
      thresholdMinDim: thresholdMinDim,
      gapToGlobalThreshold: globalDCI - thresholdDCI,
      criticalDimensions: criticalDimensions,
      diagnosticReason: diagnosticReason
    };

    // 5. Dekomposisi Akurasi Pilihan (Opportunity Capture vs. Risk Avoidance) & Gaya Kognitif
    const bestPrecisionPct = Math.round((exactBestMatches / 20) * 100);
    const worstAvoidancePct = Math.round((exactWorstAvoided / 20) * 100);
    const asymmetryDelta = bestPrecisionPct - worstAvoidancePct;

    let styleKey = "reactive_developing";
    if (bestPrecisionPct >= 65 && worstAvoidancePct >= 65) {
      styleKey = "strategic_optimizer";
    } else if (worstAvoidancePct >= 65 && bestPrecisionPct < 65) {
      styleKey = "defensive_risk_averse";
    } else if (bestPrecisionPct >= 65 && worstAvoidancePct < 65) {
      styleKey = "high_exposure_tactician";
    }

    const styleCatalog = rData.gaya_kognitif_keputusan || {};
    const styleDetail = styleCatalog[styleKey] || {
      judul: "Reactive Situational Responder",
      tagline: "-",
      deskripsi_kognitif: "-",
      implikasi_kerja: "-",
      strategi_kalibrasi: "-"
    };

    const cognitiveStyle = {
      styleKey: styleKey,
      bestPrecisionPct: bestPrecisionPct,
      worstAvoidancePct: worstAvoidancePct,
      exactBestCount: exactBestMatches,
      exactWorstCount: exactWorstAvoided,
      fatalReversalCount: fatalReversalCount,
      asymmetryDelta: asymmetryDelta,
      ...styleDetail
    };

    // 6. Pemeringkatan Dimensi, Indeks Keseimbangan (Spread Gap), & Arketipe Kepemimpinan
    const dimensionRanking = canonicalDimOrder
      .map((key, idx) => {
        const dciVal = dimDCI[key];
        const rawVal = Number(dimRawScores[key].toFixed(2));
        const info = dimMetaRubrik[key] || defaultDimLabels[key];
        let badgeClass = "pill-moderate";
        if (dciVal >= 86) badgeClass = "pill-superior";
        else if (dciVal >= 71) badgeClass = "pill-proficient";
        else if (dciVal >= 51) badgeClass = "pill-moderate";
        else badgeClass = "pill-impaired";

        return {
          canonicalIdx: idx,
          key: key,
          kode: info.kode || defaultDimLabels[key].kode,
          nama: info.nama || defaultDimLabels[key].nama,
          dci: dciVal,
          rawScore: rawVal,
          gapToThreshold: dciVal - thresholdDCI,
          badgeClass: badgeClass
        };
      })
      .sort((a, b) => {
        if (b.dci !== a.dci) return b.dci - a.dci;
        if (b.rawScore !== a.rawScore) return b.rawScore - a.rawScore;
        return a.canonicalIdx - b.canonicalIdx;
      })
      .map((item, rankIdx) => {
        let peranDimensi = "Area Pengembangan (Developing)";
        if (rankIdx === 0 && item.dci >= 71) peranDimensi = "Kekuatan Utama (Core Anchor)";
        else if (item.dci < thresholdMinDim) peranDimensi = "Titik Kritis (Critical Bottleneck)";
        else if (item.dci >= thresholdDCI) peranDimensi = "Kompeten (Managerial Ready)";

        return {
          ...item,
          rank: rankIdx + 1,
          peranDimensi: peranDimensi
        };
      });

    const topDim = dimensionRanking[0];
    const weakDim = dimensionRanking[dimensionRanking.length - 1];
    const secondWeakDim = dimensionRanking[dimensionRanking.length - 2];
    const spreadGap = topDim.dci - weakDim.dci;

    let balanceKey = "moderately_differentiated";
    if (spreadGap <= 15) balanceKey = "balanced_generalist";
    else if (spreadGap >= 30) balanceKey = "lopsided_spiky";

    const balanceCatalog = rData.indeks_keseimbangan_profil || {};
    const balanceDetail = balanceCatalog[balanceKey] || {
      label: "Differentiated Profile",
      deskripsi: "-",
      rekomendasi_pengelolaan: "-"
    };

    const balanceProfile = {
      balanceKey: balanceKey,
      topDim: topDim,
      weakDim: weakDim,
      secondWeakDim: secondWeakDim,
      spreadGap: spreadGap,
      ...balanceDetail
    };

    // Penentuan Arketipe Kepemimpinan (12 Kombinasi Silang atau Balanced Orchestrator)
    const archetypeCatalog = rData.arketype_kepemimpinan || {};
    const archetypeKey = spreadGap <= 15
      ? "BALANCED_ORCHESTRATOR"
      : `${topDim.kode}_${weakDim.kode}`;
    const archetypeDetail = archetypeCatalog[archetypeKey] || archetypeCatalog["BALANCED_ORCHESTRATOR"] || {
      nama_arketipe: "The Balanced Executive Orchestrator",
      julukan: "Pemimpin Taktis Terintegrasi",
      dinamika_kerja: "-",
      sweet_spot: "-",
      derailer_risiko: "-",
      kunci_akselerasi: "-"
    };

    const archetype = {
      archetypeKey: archetypeKey,
      ...archetypeDetail
    };

    // 7. Ekstraksi Detail Diagnosis Lengkap per Dimensi dari rubrik.json
    const getDimLevelKey = (dciVal) => {
      if (dciVal >= 86) return "Sangat_Tinggi";
      if (dciVal >= 71) return "Tinggi";
      if (dciVal >= 51) return "Sedang";
      if (dciVal >= 36) return "Rendah";
      return "Sangat_Rendah";
    };

    const dimDetails = {};
    dimensionRanking.forEach(rankedItem => {
      const key = rankedItem.key;
      const dciVal = rankedItem.dci;
      const levelKey = getDimLevelKey(dciVal);
      const dimRubrik = dimMetaRubrik[key] || {};
      const levelDetail = (dimRubrik.kategori_skor && dimRubrik.kategori_skor[levelKey]) || {
        rentang_dci: "-",
        kategori: "Moderate",
        deskripsi_perilaku: "-",
        kekuatan_kunci: [],
        blind_spot_risiko: [],
        dampak_tim_organisasi: "-",
        saran_pengembangan: "-",
        rencana_aksi_30_hari: []
      };

      dimDetails[key] = {
        kode: rankedItem.kode,
        nama: rankedItem.nama,
        dci: dciVal,
        rawScore: rankedItem.rawScore,
        rank: rankedItem.rank,
        gapToThreshold: rankedItem.gapToThreshold,
        peranDimensi: rankedItem.peranDimensi,
        badgeClass: rankedItem.badgeClass,
        levelKey: levelKey,
        fokus_pengukuran: dimRubrik.fokus_pengukuran || "-",
        fokus_pengembangan_70_20_10: dimRubrik.fokus_pengembangan_70_20_10 || {
          pengalaman_70: "-",
          sosial_mentoring_20: "-",
          pembelajaran_10: "-"
        },
        pertanyaan_refleksi: Array.isArray(dimRubrik.pertanyaan_refleksi) ? dimRubrik.pertanyaan_refleksi : [],
        ...levelDetail
      };
    });

    // 8. Audit Skenario Kritis (Top 2 Alignment & Top 2 Deviation)
    const sortedByBest = [...scenarioLogs].sort((a, b) => {
      if (b.scenarioScore !== a.scenarioScore) return b.scenarioScore - a.scenarioScore;
      return a.id - b.id;
    });
    const sortedByGap = [...scenarioLogs].sort((a, b) => {
      if (a.scenarioScore !== b.scenarioScore) return a.scenarioScore - b.scenarioScore;
      return a.id - b.id;
    });

    const scenarioAudit = {
      allScenarios: scenarioLogs,
      topAligned: sortedByBest.slice(0, 2),
      biggestGaps: sortedByGap.slice(0, 2)
    };

    // 9. Kurva Stabilitas & Konsistensi Penalaran (Fase 1: 1-7, Fase 2: 8-14, Fase 3: 15-20)
    const calcPhaseAvg = (startId, endId) => {
      const subset = scenarioLogs.filter(s => s.id >= startId && s.id <= endId);
      if (subset.length === 0) return 0;
      const sum = subset.reduce((acc, cur) => acc + cur.alignmentPct, 0);
      return Math.round(sum / subset.length);
    };

    const phase1DCI = calcPhaseAvg(1, 7);
    const phase2DCI = calcPhaseAvg(8, 14);
    const phase3DCI = calcPhaseAvg(15, 20);
    const deltaEndStart = phase3DCI - phase1DCI;

    let stabilityKey = "consistent_high_endurance";
    if (deltaEndStart <= -15) {
      stabilityKey = "cognitive_fatigue_drop";
    } else if (deltaEndStart >= 15) {
      stabilityKey = "warm_up_progression";
    } else if (Math.abs(phase2DCI - phase1DCI) >= 18 || Math.abs(phase3DCI - phase2DCI) >= 18) {
      stabilityKey = "fluctuating_contextual";
    }

    const stabilityCatalog = rData.analisis_stabilitas_penalaran || {};
    const stabilityDetail = stabilityCatalog[stabilityKey] || {
      label: "Stabilitas Kognitif Konsisten",
      deskripsi: "-"
    };

    const reasoningStability = {
      stabilityKey: stabilityKey,
      phase1DCI: phase1DCI,
      phase2DCI: phase2DCI,
      phase3DCI: phase3DCI,
      deltaEndStart: deltaEndStart,
      ...stabilityDetail
    };

    // 10. Pemetaan Role-Fit & Peta Jalan IDP 30-60-90 Hari (Fokus 2 Dimensi Terendah)
    const roleFitCatalog = rData.matriks_kesesuaian_peran || {};
    const roleFit = roleFitCatalog[matchedNorma.kode_level] || {
      posisi_optimal: "-",
      lingkungan_kerja_ideal: "-",
      lingkungan_berisiko_tinggi: "-"
    };

    const priorityDimsForIDP = [weakDim.key, secondWeakDim.key].map(k => dimDetails[k]);
    const idpRoadmap = {
      primaryFocus: priorityDimsForIDP[0],
      secondaryFocus: priorityDimsForIDP[1],
      coachingPrompts: [
        ...(priorityDimsForIDP[0].pertanyaan_refleksi || []).slice(0, 2),
        ...(priorityDimsForIDP[1].pertanyaan_refleksi || []).slice(0, 1)
      ]
    };

    return {
      isInvalid: false,
      // Properti Kompatibel Versi 1.0
      totalRawScore: totalRawScore.toFixed(2),
      globalDCI: globalDCI,
      globalCategory: matchedNorma.kategori,
      globalRec: matchedNorma.rekomendasi_manajerial,
      matchRatePct: bestPrecisionPct,
      dimRawScores: dimRawScores,
      dimDCI: dimDCI,
      dimDetails: dimDetails,

      // Properti Diagnostik Eksekutif Versi 2.0
      rubrikMeta: {
        kode_tes: rData.kode_tes || "KU9",
        nama_tes: rData.nama_tes || "APACA Work Decision-Making & Judgment Test (WDJT)",
        informasi_umum: rData.informasi_umum || "",
        psikolog: rData.psikolog_penanggung_jawab || {
          nama: "Dra. Fitriani Rahayu, M.Psi., Psikolog",
          sipp: "2026-0819-PSI-01"
        },
        panduan_manajerial: rData.panduan_interpretasi_manajerial || {}
      },
      globalNorma: matchedNorma,
      readinessGate: readinessGate,
      cognitiveStyle: cognitiveStyle,
      dimensionRanking: dimensionRanking,
      balanceProfile: balanceProfile,
      archetype: archetype,
      scenarioAudit: scenarioAudit,
      reasoningStability: reasoningStability,
      roleFit: roleFit,
      idpRoadmap: idpRoadmap
    };
  },

  /**
   * Mengirimkan Hasil Rekap KU9 ke Google Apps Script (GAS)
   */
  async sendRekapToGAS(answers, userSession, evaluationResult) {
    if (!evaluationResult || evaluationResult.isInvalid) return;

    const dci = evaluationResult.dimDCI;
    const scoreStr = `QDM:${dci.Kualitas_Decision_Making}%, DELE:${dci.Delegasi_Efektif}%, PRIO:${dci.Skala_Prioritas}%, CRIS:${dci.Penanganan_Krisis}%`;

    const now = new Date();
    const formattedTimestamp = now.getFullYear() + "-" +
      String(now.getMonth() + 1).padStart(2, '0') + "-" +
      String(now.getDate()).padStart(2, '0') + " " +
      String(now.getHours()).padStart(2, '0') + ":" +
      String(now.getMinutes()).padStart(2, '0') + ":" +
      String(now.getSeconds()).padStart(2, '0');

    const archetypeName = evaluationResult.archetype ? evaluationResult.archetype.nama_arketipe : "-";
    const gateStatus = evaluationResult.readinessGate ? evaluationResult.readinessGate.statusKey : "-";

    const payload = {
      timestamp: formattedTimestamp,
      kode_akses: userSession.kode_akses || "-",
      nama_lengkap: userSession.nama_lengkap || "-",
      asal_instansi: userSession.asal_instansi || "Umum",
      daerah: `${userSession.asal_kabupaten || ''}, ${userSession.asal_provinsi || ''}`.replace(/^,\s*|\s*,\s*$/g, '') || "Umum",
      kode_modul: "KU9",
      skor_mentah: `DCI: ${evaluationResult.globalDCI}% (RS: ${evaluationResult.totalRawScore})`,
      standard_score: `${scoreStr} | Best:${evaluationResult.matchRatePct}% | WorstAvoid:${evaluationResult.cognitiveStyle.worstAvoidancePct}% | Gate:${gateStatus}`,
      kategori_hasil: `Kategori: ${evaluationResult.globalCategory} | Arketipe: ${archetypeName}`,
      raw_answers: JSON.stringify(answers)
    };

    try {
      fetch(REKAP_GAS_ENDPOINT, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      console.log("Sistem Rekap KU9 v2.0: Data WDJT berhasil terkirim.");
    } catch (error) {
      console.error("Sistem Rekap Error KU9:", error);
    }
  }
};
