/* ==========================================================================
   PATS PORTAL - SCORING ENGINE KS13: APACA Learning Affective & Motivational Profile (LAMP)
   Versi 2.0 - Clinical Executive Diagnostic & Automated Rekap System
   Sinkronisasi Penuh dengan rubrik.json v2.0-Clinical-Executive
   ========================================================================== */

const REKAP_GAS_ENDPOINT = "https://script.google.com/macros/s/AKfycbxMq4NjUbe0YCiYRrMXG4TvztEi8B7xpc04Te3JNNV7BBnQSCMFD1CgB0lRBUFDINWY/exec";

const KS13_Scoring = {
  /**
   * Mengevaluasi seluruh 96 item KS13 LAMP dan menghasilkan paket diagnostik lengkap Bab I - VII.
   * @param {Object} answers - Map jawaban { [questionId]: nilai (1-4) }
   * @param {Object} soalData - Objek hasil fetch soal.json
   * @param {Object} rubrikData - Objek hasil fetch rubrik.json v2.0
   * @param {Object|null} userSession - Opsional, data sesi peserta untuk personalisasi narasi
   */
  evaluate(answers = {}, soalData = {}, rubrikData = {}, userSession = null) {
    // ========================================================================
    // 1. VALIDITAS PENGERJAAN & DISTRIBUSI RESPON (BAB 1B)
    // ========================================================================
    const answerValues = Object.values(answers).map(v => Number(v)).filter(v => !isNaN(v));
    const totalAnswered = answerValues.length;
    const uniqueAnswers = new Set(answerValues);

    // Flag Invariance Total (Careless Responding)
    if (totalAnswered >= 96 && uniqueAnswers.size === 1) {
      return {
        isInvalid: true,
        message: "Flag: INVALID - CARELESS RESPONDING (Jawaban terdeteksi seragam pada seluruh 96 butir soal)."
      };
    }

    const responseValidity = this._analyzeResponseValidity(answerValues, rubrikData);

    // ========================================================================
    // 2. AKUMULASI SKOR MENTAH (RAW SCORE) BERDASARKAN soal.json
    // ========================================================================
    const motivationRaw = {
      "Intrinsic": 0,
      "Identified": 0,
      "Introjected": 0,
      "External": 0,
      "Social": 0,
      "Achievement": 0
    };

    const affectiveRaw = {
      "Self-Efficacy": 0,
      "Interest & Curiosity": 0,
      "Persistence & Grit": 0,
      "Emotional Regulation": 0,
      "Growth Mindset": 0
    };

    const itemCounts = {
      "Intrinsic": 0, "Identified": 0, "Introjected": 0, "External": 0, "Social": 0, "Achievement": 0,
      "Self-Efficacy": 0, "Interest & Curiosity": 0, "Persistence & Grit": 0, "Emotional Regulation": 0, "Growth Mindset": 0
    };

    if (soalData && Array.isArray(soalData.questions)) {
      soalData.questions.forEach(q => {
        const val = Number(answers[q.id]) || 1;

        if (q.dimensi === "Motivational Spectrum") {
          const sub = q.sub_dimensi;
          if (motivationRaw[sub] !== undefined) {
            motivationRaw[sub] += val;
            itemCounts[sub] += 1;
          }
        } else if (affectiveRaw[q.dimensi] !== undefined) {
          affectiveRaw[q.dimensi] += val;
          itemCounts[q.dimensi] += 1;
        }
      });
    }

    // ========================================================================
    // 3. HITUNG PERSENTASE SPEKTRUM MOTIVASI (6 TIPE) & PEMERINGKATAN (BAB III)
    // ========================================================================
    const motivationScores = {};
    for (const [subType, rs] of Object.entries(motivationRaw)) {
      const count = itemCounts[subType] || 4;
      const minVal = count * 1;
      const maxVal = count * 4;
      const range = maxVal - minVal;
      const pct = range > 0 ? Math.round(((rs - minVal) / range) * 100) : 0;
      motivationScores[subType] = Math.max(0, Math.min(100, pct));
    }

    // Prioritas urutan tie-break yang sehat secara psikometrik (otonom lebih dulu jika skor identik)
    const tieBreakPriority = {
      "Intrinsic": 1,
      "Identified": 2,
      "Achievement": 3,
      "Social": 4,
      "Introjected": 5,
      "External": 6
    };

    const spektrumDetail = (rubrikData && rubrikData.spektrum_motivasi_detail) ? rubrikData.spektrum_motivasi_detail : {};

    const sortedMotivations = Object.entries(motivationScores)
      .map(([type, pct]) => ({
        type,
        pct,
        rs: motivationRaw[type],
        maxRs: (itemCounts[type] || 4) * 4,
        detail: spektrumDetail[type] || {
          nama_tipe: type,
          kategori_sdt: "-",
          deskripsi: "-",
          interpretasi_pendorong: "-",
          pemicu_semangat: [],
          pembunuh_semangat: [],
          panduan_orang_tua: "-",
          panduan_guru: "-",
          catatan_jika_terendah: "-"
        }
      }))
      .sort((a, b) => {
        if (b.pct !== a.pct) return b.pct - a.pct;
        return (tieBreakPriority[a.type] || 99) - (tieBreakPriority[b.type] || 99);
      });

    const topDriver1 = sortedMotivations[0];
    const topDriver2 = sortedMotivations[1];
    const lowestDriver = sortedMotivations[sortedMotivations.length - 1];
    const isTopMotivationTied = topDriver1.pct === topDriver2.pct;

    const dualEngineSynergy = this._resolveDualEngineSynergy(
      topDriver1.type,
      topDriver2.type,
      isTopMotivationTied,
      rubrikData
    );

    // ========================================================================
    // 4. HITUNG PERSENTASE & BEDAH 5 DIMENSI AFEKTIF UTAMA (BAB IV)
    // ========================================================================
    const affectiveScores = {};
    const affectiveRows = [];
    let totalAffectiveSum = 0;

    const affRubrik = (rubrikData && rubrikData.rubrik_dimensi_afektif) ? rubrikData.rubrik_dimensi_afektif : {};

    for (const [dimKey, rs] of Object.entries(affectiveRaw)) {
      const count = itemCounts[dimKey] || (dimKey === "Growth Mindset" ? 8 : 16);
      const minVal = count * 1;
      const maxVal = count * 4;
      const range = maxVal - minVal;

      const pct = range > 0 ? Math.round(((rs - minVal) / range) * 100) : 0;
      const safePct = Math.max(0, Math.min(100, pct));

      affectiveScores[dimKey] = safePct;
      totalAffectiveSum += safePct;

      let levelKey = "Tinggi (61% - 100%)";
      let levelLabel = "Tinggi";
      if (safePct <= 40) {
        levelKey = "Rendah (0% - 40%)";
        levelLabel = "Rendah";
      } else if (safePct <= 60) {
        levelKey = "Sedang (41% - 60%)";
        levelLabel = "Sedang";
      }

      const dimInfo = affRubrik[dimKey] || {};
      const dimAnalisis = (dimInfo.analisis_tingkat_skor && dimInfo.analisis_tingkat_skor[levelKey])
        ? dimInfo.analisis_tingkat_skor[levelKey]
        : {};

      affectiveRows.push({
        dimensi: dimKey,
        judul_dimensi: dimInfo.judul_dimensi || dimKey,
        deskripsi_umum: dimInfo.deskripsi_umum || "-",
        rs: rs,
        maxRs: maxVal,
        percentage: safePct,
        level: levelLabel,
        levelKey: levelKey,
        kondisi: dimAnalisis.kondisi || "-",
        interpretasi: dimAnalisis.interpretasi || "-",
        dampak_akademik: dimAnalisis.dampak_akademik || "-",
        tanda_sehari_hari: Array.isArray(dimAnalisis.tanda_sehari_hari) ? dimAnalisis.tanda_sehari_hari : [],
        akar_dinamika: dimAnalisis.akar_dinamika || "-",
        saran_pengembangan: dimAnalisis.saran_pengembangan || "-",
        saran_siswa: dimAnalisis.saran_siswa || dimAnalisis.saran_pengembangan || "-",
        saran_pendamping: dimAnalisis.saran_pendamping || dimAnalisis.saran_pengembangan || "-"
      });
    }

    // ========================================================================
    // 5. ACADEMIC RESILIENCE INDEX & NORMA GLOBAL (BAB 1E)
    // ========================================================================
    const overallIndex = Math.round(totalAffectiveSum / Object.keys(affectiveRaw).length);
    const matchedNorm = this._resolveGlobalNorm(overallIndex, rubrikData);

    // ========================================================================
    // 6. NERACA OTONOMI MOTIVASI (SDT) & MATRIKS STRENGTH/GAP (BAB 2B & 2C)
    // ========================================================================
    const autonomyBalance = this._computeAutonomyBalance(motivationScores, rubrikData);
    const strengthGapAnalysis = this._computeStrengthGapAnalysis(affectiveRows, rubrikData);

    // ========================================================================
    // 7. ARKETIPE PEMBELAJAR / LEARNING PERSONA (BAB 1D)
    // ========================================================================
    const archetype = this._resolveArchetype(
      overallIndex,
      affectiveScores,
      motivationScores,
      topDriver1,
      autonomyBalance,
      rubrikData
    );

    // ========================================================================
    // 8. RADAR PERINGATAN DINI (4 RISIKO) & 13 POLA KOMBINASI AFEKTIF (BAB V)
    // ========================================================================
    const earlyWarnings = this._computeEarlyWarnings(
      affectiveScores,
      motivationScores,
      autonomyBalance,
      rubrikData
    );

    const combinationResult = this._detectAffectiveCombinations(
      overallIndex,
      affectiveScores,
      motivationScores,
      rubrikData
    );

    // ========================================================================
    // 9. PLAYBOOK PRAKTIS: KOMUNIKASI, EKOSISTEM, ROADMAP 4 MINGGU & REFLEKSI (BAB VI)
    // ========================================================================
    const weakestDimKey = strengthGapAnalysis.weakestDimension.dimensi;
    const isOptimalProfile = strengthGapAnalysis.weakestDimension.percentage >= 70 && overallIndex >= 75;
    const roadmapKey = isOptimalProfile ? "Pengayaan_Optimal" : weakestDimKey;

    const communicationGuide = this._resolveCommunicationGuide(weakestDimKey, rubrikData);
    const learningEcosystem = this._resolveLearningEcosystem(affectiveScores, motivationScores, topDriver1, rubrikData);
    const actionRoadmap = this._resolveActionRoadmap(roadmapKey, weakestDimKey, isOptimalProfile, rubrikData);
    const selfReflection = this._resolveSelfReflection(roadmapKey, rubrikData);

    // ========================================================================
    // 10. JENJANG TRIAGE PENDAMPINGAN (BAB 7A)
    // ========================================================================
    const triage = this._resolveTriageLevel(
      overallIndex,
      earlyWarnings,
      combinationResult.detected,
      rubrikData
    );

    // ========================================================================
    // 11. RINGKASAN EKSEKUTIF NARATIF PERSONAL (BAB 1C)
    // ========================================================================
    const participantName = (userSession && userSession.nama_lengkap && userSession.nama_lengkap.trim() !== "")
      ? userSession.nama_lengkap.trim()
      : "Peserta";

    const executiveNarrative = this._buildExecutiveNarrative({
      participantName,
      overallIndex,
      globalNorm: matchedNorm,
      archetype,
      topDriver1,
      topDriver2,
      isTopMotivationTied,
      autonomyBalance,
      strengthGapAnalysis,
      triage
    });

    // Metadata Penanggung Jawab & Etik langsung dari rubrik.json
    const psikologInfo = (rubrikData && rubrikData.psikolog_penanggung_jawab)
      ? rubrikData.psikolog_penanggung_jawab
      : { nama: "Tim Asesmen APACA", sipp: "-" };

    const disclaimerEtik = (rubrikData && rubrikData.disclaimer_etik)
      ? rubrikData.disclaimer_etik
      : "Hasil asesmen ini merupakan potret dinamis kondisi motivasi dan afektif saat pengerjaan tes.";

    return {
      isInvalid: false,
      meta: {
        kode_tes: (rubrikData && rubrikData.kode_tes) || "KS13",
        nama_tes: (rubrikData && rubrikData.nama_tes) || "APACA Learning Affective & Motivational Profile (LAMP)",
        versi_rubrik: (rubrikData && rubrikData.versi_rubrik) || "2.0-Clinical-Executive",
        psikolog: psikologInfo,
        disclaimer_etik: disclaimerEtik
      },
      // Bab I
      responseValidity: responseValidity,
      executiveNarrative: executiveNarrative,
      archetype: archetype,
      overallIndex: overallIndex,
      globalNorm: matchedNorm,
      // Bab II
      autonomyBalance: autonomyBalance,
      strengthGapAnalysis: strengthGapAnalysis,
      // Bab III
      motivationScores: motivationScores,
      sortedMotivations: sortedMotivations,
      rankedMotivations: {
        top1: topDriver1,
        top2: topDriver2,
        lowest: lowestDriver,
        isTopTied: isTopMotivationTied
      },
      dualEngineSynergy: dualEngineSynergy,
      // Bab IV
      affectiveScores: affectiveScores,
      affectiveRows: affectiveRows,
      // Bab V
      earlyWarnings: earlyWarnings,
      detectedCombinations: combinationResult.detected,
      isFallbackCombination: combinationResult.isFallback,
      // Bab VI
      playbook: {
        focusDimension: weakestDimKey,
        isOptimalProfile: isOptimalProfile,
        communicationGuide: communicationGuide,
        learningEcosystem: learningEcosystem,
        actionRoadmap: actionRoadmap,
        selfReflection: selfReflection
      },
      // Bab VII
      triage: triage
    };
  },

  /* --------------------------------------------------------------------------
     INTERNAL HELPER FUNCTIONS (DIAGNOSTIC EXTRACTORS)
     -------------------------------------------------------------------------- */

  _analyzeResponseValidity(answerValues, rubrikData) {
    const total = answerValues.length;
    const counts = { 1: 0, 2: 0, 3: 0, 4: 0 };
    answerValues.forEach(v => {
      if (counts[v] !== undefined) counts[v] += 1;
    });

    const pct = {
      1: total > 0 ? Math.round((counts[1] / total) * 100) : 0,
      2: total > 0 ? Math.round((counts[2] / total) * 100) : 0,
      3: total > 0 ? Math.round((counts[3] / total) * 100) : 0,
      4: total > 0 ? Math.round((counts[4] / total) * 100) : 0
    };

    const maxSingleShare = total > 0 ? Math.max(counts[1], counts[2], counts[3], counts[4]) / total : 0;
    const extremeShare = total > 0 ? (counts[1] + counts[4]) / total : 0;
    const neutralShare = total > 0 ? (counts[2] + counts[3]) / total : 0;

    let key = "valid_konsisten";
    if (total === 0 || maxSingleShare >= 0.82) {
      key = "kurang_bervariasi";
    } else if (extremeShare >= 0.72) {
      key = "cenderung_ekstrem";
    } else if (neutralShare >= 0.75) {
      key = "cenderung_netral";
    }

    const dict = (rubrikData && rubrikData.indikator_validitas_respon) ? rubrikData.indikator_validitas_respon : {};
    const info = dict[key] || {
      label: "Valid & Konsisten",
      warna: "#059669",
      deskripsi: "Distribusi jawaban berada dalam batas kewajaran psikometrik."
    };

    return {
      kode: key,
      label: info.label,
      warna: info.warna,
      deskripsi: info.deskripsi,
      totalAnswered: total,
      distribusiPersen: pct
    };
  },

  _resolveGlobalNorm(overallIndex, rubrikData) {
    const globalNorms = (rubrikData && Array.isArray(rubrikData.norma_kategorisasi_global))
      ? rubrikData.norma_kategorisasi_global
      : [];

    const fallbackNorm = {
      rentang_skor_persen: "41% - 60%",
      t_score: "45 ≤ T < 55",
      kategori: "Moderat (Vulnerable)",
      label_status: "MODERAT & RENTAN",
      deskripsi_kondisi: "Memiliki niat dan modal dasar untuk belajar, namun ketahanan mental mudah goyah saat tekanan meningkat.",
      dampak_akademik: "Semangat belajar cenderung naik-turun mengikuti tingkat kesulitan materi.",
      tindakan_lanjutan: "Berikan pendampingan terstruktur namun hangat serta latih rutinitas belajar harian."
    };

    let targetRange = "0% - 20%";
    if (overallIndex >= 81) targetRange = "81% - 100%";
    else if (overallIndex >= 61) targetRange = "61% - 80%";
    else if (overallIndex >= 41) targetRange = "41% - 60%";
    else if (overallIndex >= 21) targetRange = "21% - 40%";

    return globalNorms.find(n => n.rentang_skor_persen === targetRange) || fallbackNorm;
  },

  _computeAutonomyBalance(motivationScores, rubrikData) {
    const autonomousScore = Math.round(((motivationScores["Intrinsic"] || 0) + (motivationScores["Identified"] || 0)) / 2);
    const controlledScore = Math.round(((motivationScores["External"] || 0) + (motivationScores["Introjected"] || 0)) / 2);
    const socialAchievementScore = Math.round(((motivationScores["Social"] || 0) + (motivationScores["Achievement"] || 0)) / 2);
    const gap = autonomousScore - controlledScore;

    const totalAutoCtrl = autonomousScore + controlledScore;
    const autonomousShare = totalAutoCtrl > 0 ? Math.round((autonomousScore / totalAutoCtrl) * 100) : 50;
    const controlledShare = 100 - autonomousShare;

    let key = "seimbang_transisional";
    if (gap >= 20 && autonomousScore >= 65) {
      key = "sangat_otonom";
    } else if (gap >= 8) {
      key = "cenderung_otonom";
    } else if (gap <= -8 || (controlledScore >= 65 && autonomousScore < 50)) {
      key = "cenderung_terkontrol";
    }

    const dict = (rubrikData && rubrikData.neraca_otonomi_motivasi) ? rubrikData.neraca_otonomi_motivasi : {};
    const info = dict[key] || {
      label: "Seimbang / Transisional",
      warna: "#d97706",
      ringkasan: "Dorongan internal dan eksternal berada dalam porsi yang hampir seimbang.",
      implikasi_pendampingan: "Gunakan struktur eksternal sebagai jembatan sementara menuju kemandirian penuh."
    };

    return {
      kode: key,
      label: info.label,
      warna: info.warna,
      ringkasan: info.ringkasan,
      implikasi_pendampingan: info.implikasi_pendampingan,
      autonomousScore: autonomousScore,
      controlledScore: controlledScore,
      socialAchievementScore: socialAchievementScore,
      gap: gap,
      autonomousShare: autonomousShare,
      controlledShare: controlledShare
    };
  },

  _computeStrengthGapAnalysis(affectiveRows, rubrikData) {
    const sortedDesc = [...affectiveRows].sort((a, b) => b.percentage - a.percentage);
    const sortedAsc = [...affectiveRows].sort((a, b) => a.percentage - b.percentage);

    const strongest = sortedDesc[0];
    const weakest = sortedAsc[0];
    const spreadGap = strongest.percentage - weakest.percentage;

    let profileKey = "merata_stabil";
    if (spreadGap > 30) {
      profileKey = "timpang_spiky";
    } else if (spreadGap > 15) {
      profileKey = "dinamis_selektif";
    }

    const dict = (rubrikData && rubrikData.profil_ketimpangan_afektif) ? rubrikData.profil_ketimpangan_afektif : {};
    const profileInfo = dict[profileKey] || {
      label: "Profil Dinamis & Selektif",
      ringkasan: "Terdapat variasi alami antar-dimensi afektif."
    };

    return {
      strongestDimension: strongest,
      weakestDimension: weakest,
      topStrengths: sortedDesc.slice(0, 2),
      priorityAreas: sortedAsc.slice(0, 2),
      spreadGap: spreadGap,
      balanceProfile: {
        kode: profileKey,
        label: profileInfo.label,
        ringkasan: profileInfo.ringkasan
      }
    };
  },

  _resolveArchetype(overallIndex, aff, mot, topDriver1, autonomyBalance, rubrikData) {
    let key = "sensitive_learner";

    if (overallIndex <= 40) {
      key = "fragile_struggler";
    } else if (((mot["Introjected"] || 0) >= 65 || (mot["Achievement"] || 0) >= 70) && (aff["Emotional Regulation"] || 0) <= 45) {
      key = "high_tension_perfectionist";
    } else if (overallIndex >= 65 && autonomyBalance.autonomousScore >= 65 && (topDriver1.type === "Intrinsic" || topDriver1.type === "Identified")) {
      key = "self_driven_explorer";
    } else if (overallIndex >= 61 && (topDriver1.type === "Achievement" || ((mot["Achievement"] || 0) >= 65 && (aff["Persistence & Grit"] || 0) >= 61))) {
      key = "strategic_achiever";
    } else if (topDriver1.type === "Social" || ((mot["Social"] || 0) >= 65 && overallIndex >= 45)) {
      key = "relational_collaborator";
    } else if (((aff["Interest & Curiosity"] || 0) >= 60 || (aff["Growth Mindset"] || 0) >= 60) && ((aff["Persistence & Grit"] || 0) <= 50 || (aff["Self-Efficacy"] || 0) <= 50)) {
      key = "potential_sleeper";
    } else if (topDriver1.type === "External" || autonomyBalance.controlledScore > autonomyBalance.autonomousScore + 10) {
      key = "compliant_performer";
    } else if (overallIndex >= 65) {
      key = "self_driven_explorer";
    } else {
      key = "sensitive_learner";
    }

    const dict = (rubrikData && rubrikData.arketipe_pembelajar) ? rubrikData.arketipe_pembelajar : {};
    const info = dict[key] || {
      julukan: "The Sensitive Striver",
      sub_judul: "Pembelajar Peka dalam Masa Penguatan",
      tagline: "Memiliki potensi bertumbuh yang kuat dengan iklim belajar yang aman dan terarah.",
      deskripsi_persona: "Peserta membutuhkan keseimbangan antara target terukur dan rasa aman emosional.",
      kekuatan_khas: "Responsif terhadap bimbingan yang hangat dan terstruktur.",
      jebakan_khas: "Rentan kehilangan fokus saat tekanan meningkat mendadak.",
      kunci_sukses: "Pecah target besar menjadi langkah kecil yang konsisten."
    };

    return { kode: key, ...info };
  },

  _resolveDualEngineSynergy(type1, type2, isTied, rubrikData) {
    const dict = (rubrikData && rubrikData.sinergi_motivasi_ganda) ? rubrikData.sinergi_motivasi_ganda : {};
    const sortedPair = [type1, type2].sort().join("+");
    const reversePair = `${type2}+${type1}`;
    const directPair = `${type1}+${type2}`;

    const matched = dict[sortedPair] || dict[directPair] || dict[reversePair] || {
      judul_sinergi: `Sinergi ${type1} & ${type2}`,
      dinamika: `Motivasi belajar digerakkan secara bersamaan oleh pendorong ${type1} dan ${type2}.`,
      strategi_optimal: "Padukan kedua pemicu semangat utama tersebut dalam rutinitas belajar harian."
    };

    return {
      pasangan: `${type1} + ${type2}`,
      isTied: isTied,
      catatan_seri: isTied
        ? `Catatan Skor Kembar: ${type1} dan ${type2} memperoleh persentase identik. Keduanya bekerja setara sebagai mesin penggerak utama peserta.`
        : "",
      ...matched
    };
  },

  _computeEarlyWarnings(aff, mot, autonomyBalance, rubrikData) {
    const dict = (rubrikData && rubrikData.indikator_peringatan_dini) ? rubrikData.indikator_peringatan_dini : {};

    const pEmotional = aff["Emotional Regulation"] || 0;
    const pSelfEfficacy = aff["Self-Efficacy"] || 0;
    const pGrit = aff["Persistence & Grit"] || 0;
    const pInterest = aff["Interest & Curiosity"] || 0;
    const pGrowth = aff["Growth Mindset"] || 0;
    const pIntrojected = mot["Introjected"] || 0;
    const pAchievement = mot["Achievement"] || 0;
    const pExternal = mot["External"] || 0;

    // 1. Risiko Exam Blank & Kecemasan Evaluasi
    const scoreExamBlank = Math.max(0, Math.min(100, Math.round(
      ((100 - pEmotional) * 0.55) + ((100 - pSelfEfficacy) * 0.25) + (pIntrojected * 0.20)
    )));
    const lvlExamBlank = (pEmotional <= 35 || scoreExamBlank >= 60) ? "Tinggi" : (scoreExamBlank >= 40 ? "Waspada" : "Rendah");

    // 2. Risiko Prokrastinasi & Mudah Menyerah
    const scoreProkrastinasi = Math.max(0, Math.min(100, Math.round(
      ((100 - pGrit) * 0.60) + ((100 - pSelfEfficacy) * 0.25) + ((100 - pInterest) * 0.15)
    )));
    const lvlProkrastinasi = (pGrit <= 35 || scoreProkrastinasi >= 60) ? "Tinggi" : (scoreProkrastinasi >= 40 ? "Waspada" : "Rendah");

    // 3. Risiko Academic Burnout & Perfeksionisme Toksik
    const scoreBurnout = Math.max(0, Math.min(100, Math.round(
      (Math.max(pIntrojected, pAchievement) * 0.45) + ((100 - pEmotional) * 0.45) + ((100 - pGrowth) * 0.10)
    )));
    const lvlBurnout = scoreBurnout >= 62 ? "Tinggi" : (scoreBurnout >= 45 ? "Waspada" : "Rendah");

    // 4. Risiko Ketergantungan Imbalan & Tekanan Luar
    const scoreExternalDep = Math.max(0, Math.min(100, Math.round(
      (pExternal * 0.50) + ((100 - autonomyBalance.autonomousScore) * 0.50)
    )));
    const lvlExternalDep = scoreExternalDep >= 60 ? "Tinggi" : (scoreExternalDep >= 42 ? "Waspada" : "Rendah");

    const buildWarning = (key, riskScore, level) => {
      const item = dict[key] || {};
      const lvlDetail = (item.level && item.level[level]) ? item.level[level] : {
        penjelasan: "-",
        langkah_antisipasi: "-"
      };
      const warna = level === "Tinggi" ? "#dc2626" : (level === "Waspada" ? "#d97706" : "#059669");

      return {
        kode: key,
        nama_indikator: item.nama_indikator || key,
        deskripsi_singkat: item.deskripsi_singkat || "",
        riskScore: riskScore,
        level: level,
        warna: warna,
        penjelasan: lvlDetail.penjelasan,
        langkah_antisipasi: lvlDetail.langkah_antisipasi
      };
    };

    return [
      buildWarning("exam_blank_kecemasan", scoreExamBlank, lvlExamBlank),
      buildWarning("prokrastinasi_menyerah", scoreProkrastinasi, lvlProkrastinasi),
      buildWarning("burnout_perfeksionisme", scoreBurnout, lvlBurnout),
      buildWarning("ketergantungan_eksternal", scoreExternalDep, lvlExternalDep)
    ];
  },

  _detectAffectiveCombinations(overallIndex, aff, mot, rubrikData) {
    const comboRules = (rubrikData && Array.isArray(rubrikData.analisis_kombinasi_afektif))
      ? rubrikData.analisis_kombinasi_afektif
      : [];

    const pSelfEfficacy = aff["Self-Efficacy"] || 0;
    const pInterest = aff["Interest & Curiosity"] || 0;
    const pGrit = aff["Persistence & Grit"] || 0;
    const pEmotional = aff["Emotional Regulation"] || 0;
    const pGrowth = aff["Growth Mindset"] || 0;

    const pIntrinsic = mot["Intrinsic"] || 0;
    const pIdentified = mot["Identified"] || 0;
    const pIntrojected = mot["Introjected"] || 0;
    const pExternal = mot["External"] || 0;
    const pSocial = mot["Social"] || 0;
    const pAchievement = mot["Achievement"] || 0;

    const ruleEvaluators = [
      // Zona Risiko Prioritas
      { id: "burnout_helplessness_alert", match: overallIndex <= 40 && pEmotional <= 40 && pSelfEfficacy <= 40 },
      { id: "chronic_avoidance_pattern", match: pGrit <= 40 && pSelfEfficacy <= 40 },
      // Zona Paradoks / Konflik Internal
      { id: "curiosity_vs_anxiety", match: pInterest >= 65 && pEmotional <= 40 },
      { id: "growth_vs_self_doubt", match: pGrowth >= 65 && pSelfEfficacy <= 40 },
      { id: "value_vs_low_grit", match: pIdentified >= 65 && pGrit <= 40 },
      { id: "perfectionist_trap", match: pIntrojected >= 65 && pEmotional <= 45 },
      { id: "fragile_high_achiever", match: pAchievement >= 65 && pGrowth <= 45 },
      { id: "social_dependency", match: pSocial >= 65 && pSelfEfficacy <= 45 },
      { id: "bored_competent_learner", match: pSelfEfficacy >= 65 && pInterest <= 40 },
      { id: "external_compliance_low_joy", match: pExternal >= 65 && pIntrinsic <= 40 },
      // Zona Sinergi Kekuatan
      { id: "peak_learning_synergy", match: overallIndex >= 75 && (pIntrinsic >= 65 || pIdentified >= 65) },
      { id: "resilient_self_starter", match: pSelfEfficacy >= 65 && pGrit >= 65 && pGrowth >= 65 },
      { id: "calm_strategic_learner", match: pEmotional >= 65 && pIdentified >= 65 }
    ];

    const detected = [];
    ruleEvaluators.forEach(rule => {
      if (rule.match) {
        const found = comboRules.find(r => r.id === rule.id);
        if (found) detected.push(found);
      }
    });

    // Smart Fallback (Mencegah bug false-positive "Harmonis" saat skor rendah)
    if (detected.length === 0) {
      const fallbacks = (rubrikData && rubrikData.fallback_kombinasi) ? rubrikData.fallback_kombinasi : {};
      let fbKey = "butuh_perhatian_umum";
      if (overallIndex >= 61) fbKey = "harmonis_tangguh";
      else if (overallIndex >= 41) fbKey = "stabil_moderat";

      const fb = fallbacks[fbKey] || {
        tipe: overallIndex >= 61 ? "sinergi" : (overallIndex >= 41 ? "paradoks" : "risiko"),
        nama_pola: overallIndex >= 61 ? "Sistem Afektif Harmonis & Seimbang" : "Profil Membutuhkan Penguatan Bertahap",
        analisis_klinis: "Tidak ditemukan kontradiksi ekstrem antar-dimensi. Fokus pengembangan mengikuti tingkat ketahanan global.",
        rekomendasi_intervensi: "Lakukan pendampingan pada dimensi afektif terendah menggunakan rencana aksi 4 minggu."
      };

      return { detected: [fb], isFallback: true };
    }

    return { detected: detected, isFallback: false };
  },

  _resolveCommunicationGuide(focusDimKey, rubrikData) {
    const dict = (rubrikData && rubrikData.panduan_komunikasi_psikologis) ? rubrikData.panduan_komunikasi_psikologis : {};
    const matched = dict[focusDimKey] || dict["Self-Efficacy"] || {
      fokus_label: `Komunikasi Suportif untuk ${focusDimKey}`,
      saat_nilai_turun: { hindari: "-", katakan: "-", mengapa: "-" },
      saat_malas_menghindari: { hindari: "-", katakan: "-", mengapa: "-" },
      saat_berhasil: { hindari: "-", katakan: "-", mengapa: "-" }
    };

    return {
      dimensi_fokus: focusDimKey,
      ...matched
    };
  },

  _resolveLearningEcosystem(aff, mot, topDriver1, rubrikData) {
    const eco = (rubrikData && rubrikData.ekosistem_metode_belajar) ? rubrikData.ekosistem_metode_belajar : {};
    const pGrit = aff["Persistence & Grit"] || 0;
    const pEmotional = aff["Emotional Regulation"] || 0;
    const pSelfEfficacy = aff["Self-Efficacy"] || 0;
    const pSocial = mot["Social"] || 0;

    // 1. Ritme Belajar Ideal
    let ritmeKey = "deep_work_block";
    if (pGrit <= 40) ritmeKey = "micro_sprint";
    else if (pGrit <= 65) ritmeKey = "structured_pomodoro";

    // 2. Lingkungan Belajar Ideal
    let lingkKey = "mandiri_eksploratif";
    if (topDriver1.type === "Social" || pSocial >= 65) {
      lingkKey = (pSelfEfficacy <= 45 || pEmotional <= 45) ? "pendampingan_hangat" : "peer_kolaboratif";
    } else if (pEmotional <= 40 || pSelfEfficacy <= 40) {
      lingkKey = "pendampingan_hangat";
    } else if (topDriver1.type === "External" || topDriver1.type === "Achievement") {
      lingkKey = "terstruktur_target";
    }

    // 3. Teknik Menangani Tugas Sulit
    let teknikKey = "eksplorasi_kontekstual";
    if (pEmotional <= 45) {
      teknikKey = "regulasi_jeda_tenang";
    } else if (pSelfEfficacy <= 45 || pGrit <= 45) {
      teknikKey = "chunking_micro_wins";
    } else if (topDriver1.type === "Achievement") {
      teknikKey = "gamifikasi_tantangan";
    }

    return {
      ritme: (eco.ritme_belajar && eco.ritme_belajar[ritmeKey]) || { judul: "-", deskripsi: "-" },
      lingkungan: (eco.lingkungan_belajar && eco.lingkungan_belajar[lingkKey]) || { judul: "-", deskripsi: "-" },
      teknik: (eco.teknik_tugas_sulit && eco.teknik_tugas_sulit[teknikKey]) || { judul: "-", deskripsi: "-" }
    };
  },

  _resolveActionRoadmap(roadmapKey, weakestDimKey, isOptimalProfile, rubrikData) {
    const dict = (rubrikData && rubrikData.rencana_aksi_4_minggu) ? rubrikData.rencana_aksi_4_minggu : {};
    const matched = dict[roadmapKey] || dict[weakestDimKey] || {
      judul_program: "Program 30 Hari Penguatan Belajar",
      tujuan_utama: "Meningkatkan konsistensi dan ketahanan afektif belajar secara bertahap.",
      minggu: []
    };

    return {
      kode_program: roadmapKey,
      dimensi_prioritas: isOptimalProfile ? "Pengayaan Potensi Optimal" : weakestDimKey,
      ...matched
    };
  },

  _resolveSelfReflection(roadmapKey, rubrikData) {
    const dict = (rubrikData && rubrikData.lembar_refleksi_mandiri) ? rubrikData.lembar_refleksi_mandiri : {};
    const prompts = dict[roadmapKey] || dict["Self-Efficacy"] || [];
    return Array.isArray(prompts) ? prompts : [];
  },

  _resolveTriageLevel(overallIndex, earlyWarnings, detectedCombinations, rubrikData) {
    const highRiskCount = earlyWarnings.filter(w => w.level === "Tinggi").length;
    const hasRiskCombo = detectedCombinations.some(c => c.tipe === "risiko");
    const hasParadoxCombo = detectedCombinations.some(c => c.tipe === "paradoks");

    let key = "level_1_mandiri";
    if (overallIndex <= 40 || highRiskCount >= 2 || hasRiskCombo) {
      key = "level_3_konsultasi_prioritas";
    } else if (overallIndex <= 60 || highRiskCount === 1 || hasParadoxCombo) {
      key = "level_2_kolaborasi";
    }

    const dict = (rubrikData && rubrikData.triage_pendampingan) ? rubrikData.triage_pendampingan : {};
    const matched = dict[key] || {
      label: "Level 2 — Pendampingan Terstruktur",
      badge_warna: "#d97706",
      ringkasan: "Disarankan pendampingan konsisten pada area prioritas.",
      langkah_utama: [],
      jadwal_evaluasi_ulang: "Evaluasi ulang dalam 3 bulan."
    };

    return {
      kode: key,
      highRiskCount: highRiskCount,
      ...matched
    };
  },

  _buildExecutiveNarrative(ctx) {
    const {
      participantName,
      overallIndex,
      globalNorm,
      archetype,
      topDriver1,
      topDriver2,
      isTopMotivationTied,
      autonomyBalance,
      strengthGapAnalysis,
      triage
    } = ctx;

    const top1Name = topDriver1.detail.nama_tipe || topDriver1.type;
    const top2Name = topDriver2.detail.nama_tipe || topDriver2.type;
    const strongest = strengthGapAnalysis.strongestDimension;
    const weakest = strengthGapAnalysis.weakestDimension;

    const driverPhrase = isTopMotivationTied
      ? `digerakkan secara setara oleh dua mesin motivasi utama, yakni ${top1Name} (${topDriver1.pct}%) dan ${top2Name} (${topDriver2.pct}%)`
      : `paling kuat digerakkan oleh motivasi ${top1Name} (${topDriver1.pct}%), dengan dukungan sekunder dari ${top2Name} (${topDriver2.pct}%)`;

    const paragraf1 = `Berdasarkan pemetaan menyeluruh terhadap 96 indikator afektif dan motivasi belajar, ${participantName} memperoleh Academic Resilience Index sebesar ${overallIndex}% yang berada pada kategori ${globalNorm.kategori} (${globalNorm.t_score || '-'}). Secara karakter pembelajar, profil ini merepresentasikan arketipe "${archetype.julukan}" — ${archetype.sub_judul}. Dari sisi mesin pendorong, semangat belajarnya ${driverPhrase}, dengan neraca kemandirian motivasi berada pada zona ${autonomyBalance.label} (Skor Otonom ${autonomyBalance.autonomousScore}% berbanding Terkontrol ${autonomyBalance.controlledScore}%).`;

    const focusPhrase = (weakest.percentage >= 70 && overallIndex >= 75)
      ? `Seluruh dimensi afektif sudah berada pada zona sangat kuat; fokus pendampingan terbaik adalah menjaga stimulasi tantangan dan mencegah kejenuhan melalui program pengayaan.`
      : `Sementara itu, area yang paling membutuhkan perhatian dan penguatan prioritas adalah ${weakest.judul_dimensi} (${weakest.percentage}% — ${weakest.kondisi}).`;

    const paragraf2 = `Modal afektif terkuat yang dapat segera dijadikan pengungkit keberhasilan adalah ${strongest.judul_dimensi} (${strongest.percentage}% — ${strongest.kondisi}), dengan pola sebaran antar-dimensi tergolong ${strengthGapAnalysis.balanceProfile.label} (selisih rentang ${strengthGapAnalysis.spreadGap}%). ${focusPhrase} Secara keseluruhan, profil ini direkomendasikan mengikuti jalur ${triage.label} dengan memanfaatkan panduan komunikasi dan rencana aksi 30 hari yang telah disusun secara personal pada bagian akhir laporan ini.`;

    return {
      paragraf_1: paragraf1,
      paragraf_2: paragraf2
    };
  },

  /**
   * Menyusun Payload dan Mengirimkan Hasil Rekap ke Google Sheets via GAS
   * (Struktur kolom dipertahankan 100% kompatibel dengan endpoint eksisting)
   */
  async sendRekapToGAS(answers, userSession, evaluationResult) {
    if (!evaluationResult || evaluationResult.isInvalid) return;

    const motStr = Object.entries(evaluationResult.motivationScores)
      .map(([m, p]) => `${m}: ${p}%`)
      .join(", ");

    const affStr = Object.entries(evaluationResult.affectiveScores)
      .map(([a, p]) => `${a}: ${p}%`)
      .join(", ");

    const now = new Date();
    const formattedTimestamp = now.getFullYear() + "-" +
      String(now.getMonth() + 1).padStart(2, '0') + "-" +
      String(now.getDate()).padStart(2, '0') + " " +
      String(now.getHours()).padStart(2, '0') + ":" +
      String(now.getMinutes()).padStart(2, '0') + ":" +
      String(now.getSeconds()).padStart(2, '0');

    const arketipeName = (evaluationResult.archetype && evaluationResult.archetype.julukan)
      ? evaluationResult.archetype.julukan
      : "-";

    const payload = {
      timestamp: formattedTimestamp,
      kode_akses: userSession.kode_akses || "-",
      nama_lengkap: userSession.nama_lengkap || "-",
      asal_instansi: userSession.asal_instansi || "Sekolah / Kampus",
      daerah: `${userSession.asal_kabupaten || ''}, ${userSession.asal_provinsi || ''}`.replace(/^,\s*|\s*,\s*$/g, '') || "Umum",
      kode_modul: "KS13",
      skor_mentah: `Ketahanan Indeks: ${evaluationResult.overallIndex}% | Top Driver: ${evaluationResult.rankedMotivations.top1.type} | Arketipe: ${arketipeName}`,
      standard_score: `Motivasi: (${motStr}) | Afektif: (${affStr})`,
      kategori_hasil: `${evaluationResult.globalNorm.kategori}`,
      raw_answers: JSON.stringify(answers)
    };

    try {
      fetch(REKAP_GAS_ENDPOINT, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      console.log("Sistem Rekap KS13 v2.0: Data pengerjaan LAMP berhasil terkirim.");
    } catch (error) {
      console.error("Sistem Rekap Error KS13:", error);
    }
  }
};
