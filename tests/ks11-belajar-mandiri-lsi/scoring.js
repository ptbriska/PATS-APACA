/* ==========================================================================
   PATS PORTAL - SCORING ENGINE KS11: APACA Learning Strategy Inventory (LSI)
   Versi 2.0-Premium | Mesin Diagnostik Mendalam & Automated Rekap Systemm
   ========================================================================== */

const REKAP_GAS_ENDPOINT = "https://script.google.com/macros/s/AKfycbxMq4NjUbe0YCiYRrMXG4TvztEi8B7xpc04Te3JNNV7BBnQSCMFD1CgB0lRBUFDINWY/exec";

const KS11_Scoring = {
  /**
   * Menghitung Skor Mentah (RS), Indeks Persentase Dimensi (Pdim), Indeks Global SRLI,
   * Estimasi T-Score, Validitas Respon, Keseimbangan Profil, 3 Fase Zimmerman,
   * Arketipe Pembelajar, 8 Pola Bottleneck, 3 Skenario Akademik, Toolkit Belajar,
   * Roadmap 4 Minggu, Protokol Coaching, Panduan Pendamping, dan Narasi Personal.
   */
  evaluate(answers, soalData, rubrikData, userSession = null) {
    const safeAnswers = answers && typeof answers === "object" ? answers : {};
    const safeRubrik = rubrikData && typeof rubrikData === "object" ? rubrikData : {};

    // ========================================================================
    // 1. VALIDASI & KUALITAS RESPON (Response Validity Check)
    // ========================================================================
    const answerValues = Object.values(safeAnswers)
      .map(v => Number(v))
      .filter(v => !Number.isNaN(v) && v >= 1 && v <= 4);

    const totalAnswered = answerValues.length;
    const uniqueAnswers = new Set(answerValues);
    const validitasRubrik = safeRubrik.validitas_respon || {};

    if (totalAnswered >= 96 && uniqueAnswers.size === 1) {
      const invalidInfo = validitasRubrik.invalid_seragam || {
        label: "Tidak Valid (Respon Seragam)",
        badge_type: "danger",
        deskripsi: "Seluruh 96 butir pernyataan dijawab dengan pilihan angka yang sama persis tanpa variasi.",
        catatan_interpretasi: "Disarankan untuk mengulang pengisian asesmen dalam kondisi tenang dan fokus."
      };
      return {
        isInvalid: true,
        message: "Flag: INVALID - CARELESS RESPONDING (Jawaban terdeteksi seragam pada seluruh 96 butir soal).",
        responseValidity: {
          key: "invalid_seragam",
          ...invalidInfo,
          totalAnswered
        }
      };
    }

    const distribution = { 1: 0, 2: 0, 3: 0, 4: 0 };
    answerValues.forEach(val => {
      if (distribution[val] !== undefined) distribution[val] += 1;
    });

    const denominator = totalAnswered > 0 ? totalAnswered : 1;
    const ratio4 = distribution[4] / denominator;
    const ratio1 = distribution[1] / denominator;
    const ratioMid = (distribution[2] + distribution[3]) / denominator;

    let validityKey = "valid_konsisten";
    if (ratio4 > 0.85) {
      validityKey = "cenderung_ekstrem_tinggi";
    } else if (ratio1 > 0.85) {
      validityKey = "cenderung_ekstrem_rendah";
    } else if (ratioMid > 0.80) {
      validityKey = "cenderung_tengah";
    }

    const responseValidity = {
      key: validityKey,
      ...(validitasRubrik[validityKey] || {
        label: "Valid & Proporsional",
        badge_type: "success",
        deskripsi: "Pola jawaban menunjukkan variasi respons yang wajar dan konsisten.",
        catatan_interpretasi: "Hasil asesmen dapat dijadikan rujukan langsung untuk pengembangan strategi belajar."
      }),
      totalAnswered,
      distribution
    };

    // ========================================================================
    // 2. AKUMULASI SKOR MENTAH 8 DIMENSI
    // ========================================================================
    const mainDimensions = [
      "Goal Setting",
      "Planning",
      "Execution",
      "Monitoring",
      "Evaluation",
      "Adaptation",
      "Resource Management",
      "Help-Seeking"
    ];

    const rawScores = {};
    const itemCounts = {};

    mainDimensions.forEach(dim => {
      rawScores[dim] = 0;
      itemCounts[dim] = 0;
    });

    if (soalData && Array.isArray(soalData.questions)) {
      soalData.questions.forEach(q => {
        const val = Number(safeAnswers[q.id]) || 1; // Likert 1..4
        const dimKey = q.dimensi;

        if (rawScores[dimKey] !== undefined) {
          rawScores[dimKey] += val;
          itemCounts[dimKey] += 1;
        }
      });
    }

    // ========================================================================
    // 3. KALKULASI PERSENTASE DIMENSI (Pdim) & EKSTRAKSI RUBRIK RINCI
    // ========================================================================
    const dimensionPercentages = {};
    const dimensionLevels = {};
    const dimensionRows = [];
    let totalPercentageSum = 0;

    const dimRubrik = safeRubrik.rubrik_dimensi || {};

    mainDimensions.forEach(dimKey => {
      const count = itemCounts[dimKey] || 12;
      const minScore = count * 1;
      const maxScore = count * 4;
      const rs = rawScores[dimKey] || minScore;
      const range = maxScore - minScore;

      const pct = range > 0 ? Math.round(((rs - minScore) / range) * 100) : 0;
      const safePct = Math.max(0, Math.min(100, pct));

      dimensionPercentages[dimKey] = safePct;
      totalPercentageSum += safePct;

      let levelText = "Rendah (0% - 40%)";
      let levelShort = "Rendah";
      if (safePct >= 61) {
        levelText = "Tinggi (61% - 100%)";
        levelShort = "Tinggi";
      } else if (safePct >= 41) {
        levelText = "Sedang (41% - 60%)";
        levelShort = "Sedang";
      }
      dimensionLevels[dimKey] = levelText;

      const dimInfo = dimRubrik[dimKey] || {};
      const dimAnalisis = (dimInfo.analisis_tingkat_skor && dimInfo.analisis_tingkat_skor[levelText])
        ? dimInfo.analisis_tingkat_skor[levelText]
        : {};

      dimensionRows.push({
        dimensi: dimKey,
        judul_dimensi: dimInfo.judul_dimensi || dimKey,
        judul_singkat: dimInfo.judul_singkat || dimKey,
        fase_srl: dimInfo.fase_srl || "",
        deskripsi_umum: dimInfo.deskripsi_umum || "-",
        aset_jembatan: dimInfo.aset_jembatan || "",
        aksi_mingguan: dimInfo.aksi_mingguan || "",
        rs: rs,
        max_rs: maxScore,
        percentage: safePct,
        level: levelText,
        level_short: levelShort,
        kondisi: dimAnalisis.kondisi || "-",
        karakteristik: dimAnalisis.karakteristik || "-",
        ciri_harian: Array.isArray(dimAnalisis.ciri_harian) ? dimAnalisis.ciri_harian : [],
        dampak_akademik: dimAnalisis.dampak_akademik || "-",
        potensi_atau_risiko: dimAnalisis.potensi_atau_risiko || "-",
        micro_habit: dimAnalisis.micro_habit || "-",
        rekomendasi_taktis: dimAnalisis.rekomendasi_taktis || "-",
        role_status: "Stabil",
        role_badge: "neutral"
      });
    });

    // ========================================================================
    // 4. RANKING TOP 2 KEKUATAN & BOTTOM 2 PRIORITAS + LABEL PERAN TABEL
    // ========================================================================
    const sortedDesc = [...dimensionRows].sort((a, b) => {
      if (b.percentage !== a.percentage) return b.percentage - a.percentage;
      return b.rs - a.rs;
    });

    const top2 = sortedDesc.slice(0, 2);
    const bottom2 = sortedDesc.slice(-2).reverse(); // index 0 = dimensi terendah mutlak
    const top2Names = new Set(top2.map(d => d.dimensi));
    const bottom2Names = new Set(bottom2.map(d => d.dimensi));

    dimensionRows.forEach(row => {
      if (top2Names.has(row.dimensi) && row.percentage >= 50) {
        row.role_status = "Kekuatan Utama";
        row.role_badge = "strength";
      } else if (row.percentage <= 45) {
        row.role_status = "Prioritas Kritis";
        row.role_badge = "critical";
      } else if (bottom2Names.has(row.dimensi) && row.percentage < 75) {
        row.role_status = "Area Prioritas";
        row.role_badge = "priority";
      } else if (row.percentage >= 61) {
        row.role_status = "Stabil";
        row.role_badge = "stable";
      } else {
        row.role_status = "Perlu Latihan";
        row.role_badge = "develop";
      }
    });

    const bridgeStrategies = top2.map((strength, idx) => {
      const gap = bottom2[idx] || bottom2[0];
      return {
        dari_dimensi: strength.dimensi,
        dari_judul: strength.judul_singkat,
        dari_skor: strength.percentage,
        ke_dimensi: gap.dimensi,
        ke_judul: gap.judul_singkat,
        ke_skor: gap.percentage,
        strategi_jembatan: strength.aset_jembatan ||
          `Manfaatkan kekuatan ${strength.judul_singkat} Anda untuk menopang rutinitas perbaikan ${gap.judul_singkat}.`,
        langkah_terapan: gap.aksi_mingguan || gap.micro_habit
      };
    });

    // ========================================================================
    // 5. INDEKS GLOBAL SRLI, NORMA & ESTIMASI T-SCORE
    // ========================================================================
    const srliIndex = Math.round(totalPercentageSum / mainDimensions.length);
    const estimatedTScore = this._estimateTScore(srliIndex);

    const globalNorms = Array.isArray(safeRubrik.norma_kategorisasi_global)
      ? safeRubrik.norma_kategorisasi_global
      : [];

    let matchedNorm = {
      rentang_skor_persen: "41% - 60%",
      t_score: "45 ≤ T < 55",
      kategori: "Moderat (Developing SRL)",
      label_status: "BERKEMBANG",
      deskripsi_kondisi: "Kapasitas regulasi belajar Anda sedang berkembang, namun penerapannya masih belum konsisten.",
      dampak_akademik: "Hasil akademik cenderung naik-turun bergantung pada kesulitan materi dan motivasi.",
      tindakan_lanjutan: "Sederhanakan jadwal belajar harian dan perkuat fase inisiasi tugas."
    };

    if (srliIndex >= 81) {
      matchedNorm = globalNorms.find(n => n.rentang_skor_persen === "81% - 100%") || matchedNorm;
    } else if (srliIndex >= 61) {
      matchedNorm = globalNorms.find(n => n.rentang_skor_persen === "61% - 80%") || matchedNorm;
    } else if (srliIndex >= 41) {
      matchedNorm = globalNorms.find(n => n.rentang_skor_persen === "41% - 60%") || matchedNorm;
    } else if (srliIndex >= 21) {
      matchedNorm = globalNorms.find(n => n.rentang_skor_persen === "21% - 40%") || matchedNorm;
    } else {
      matchedNorm = globalNorms.find(n => n.rentang_skor_persen === "0% - 20%") || matchedNorm;
    }

    // ========================================================================
    // 6. INDEKS KESEIMBANGAN PROFIL (Profile Scatter)
    // ========================================================================
    const highestDim = sortedDesc[0];
    const lowestDim = sortedDesc[sortedDesc.length - 1];
    const profileSpread = highestDim.percentage - lowestDim.percentage;

    const balanceRubrik = safeRubrik.indeks_keseimbangan_profil || {};
    let balanceKey = "variatif_moderat";
    if (profileSpread <= 20) {
      balanceKey = "seimbang";
    } else if (profileSpread > 35) {
      balanceKey = "spiky_timpang";
    }

    const profileBalance = {
      key: balanceKey,
      spread: profileSpread,
      highestDim: { dimensi: highestDim.dimensi, judul: highestDim.judul_singkat, percentage: highestDim.percentage },
      lowestDim: { dimensi: lowestDim.dimensi, judul: lowestDim.judul_singkat, percentage: lowestDim.percentage },
      ...(balanceRubrik[balanceKey] || {
        label: "Profil Variatif",
        kriteria: `Selisih ${profileSpread}%`,
        deskripsi: "Terdapat variasi skor antar dimensi strategi belajar Anda."
      })
    };

    // ========================================================================
    // 7. ANALISA 3 FASE SIKLUS BELAJAR ZIMMERMAN
    // ========================================================================
    const faseRubrik = safeRubrik.fase_siklus_srl || {};
    const phaseKeys = ["forethought", "performance", "self_reflection"];
    const defaultPhaseDims = {
      forethought: ["Goal Setting", "Planning"],
      performance: ["Execution", "Monitoring", "Resource Management"],
      self_reflection: ["Evaluation", "Adaptation", "Help-Seeking"]
    };

    const srlPhasesList = phaseKeys.map(key => {
      const cfg = faseRubrik[key] || {};
      const dims = Array.isArray(cfg.dimensi_terkait) ? cfg.dimensi_terkait : defaultPhaseDims[key];
      const avg = Math.round(
        dims.reduce((sum, d) => sum + (dimensionPercentages[d] || 0), 0) / (dims.length || 1)
      );

      let tier = "rendah";
      let tierLabel = "Rendah";
      if (avg >= 61) {
        tier = "tinggi";
        tierLabel = "Tinggi";
      } else if (avg >= 41) {
        tier = "sedang";
        tierLabel = "Sedang";
      }

      return {
        id: key,
        judul: cfg.judul || key,
        subjudul: cfg.subjudul || dims.join(" + "),
        dimensi_terkait: dims,
        deskripsi: cfg.deskripsi || "",
        score: avg,
        tier: tier,
        tier_label: tierLabel,
        interpretasi: (cfg.interpretasi && cfg.interpretasi[tier]) ? cfg.interpretasi[tier] : ""
      };
    });

    const phasesSorted = [...srlPhasesList].sort((a, b) => b.score - a.score);
    const srlPhases = {
      list: srlPhasesList,
      byId: {
        forethought: srlPhasesList[0],
        performance: srlPhasesList[1],
        self_reflection: srlPhasesList[2]
      },
      strongest: phasesSorted[0],
      weakest: phasesSorted[phasesSorted.length - 1]
    };

    // ========================================================================
    // 8. PENENTUAN ARKETIPE PEMBELAJAR (Learner Archetype - 8 Profil)
    // ========================================================================
    const goalPct = dimensionPercentages["Goal Setting"] || 0;
    const planPct = dimensionPercentages["Planning"] || 0;
    const execPct = dimensionPercentages["Execution"] || 0;
    const monPct = dimensionPercentages["Monitoring"] || 0;
    const evalPct = dimensionPercentages["Evaluation"] || 0;
    const adaptPct = dimensionPercentages["Adaptation"] || 0;
    const resPct = dimensionPercentages["Resource Management"] || 0;
    const helpPct = dimensionPercentages["Help-Seeking"] || 0;

    const foreScore = srlPhases.byId.forethought.score;
    const perfScore = srlPhases.byId.performance.score;
    const reflScore = srlPhases.byId.self_reflection.score;

    let archetypeId = "developing_explorer";
    if (srliIndex >= 80 && Math.min(foreScore, perfScore, reflScore) >= 65) {
      archetypeId = "strategic_architect";
    } else if (srliIndex <= 38) {
      archetypeId = "passive_drifter";
    } else if (
      (planPct >= 60 && execPct <= 48) ||
      (foreScore >= 60 && foreScore - perfScore >= 12 && execPct <= 55)
    ) {
      archetypeId = "perfectionist_dreamer";
    } else if (
      execPct >= 62 &&
      (goalPct <= 50 || planPct <= 50 || resPct <= 48 || adaptPct <= 48)
    ) {
      archetypeId = "tactical_grinder";
    } else if (
      reflScore >= 55 &&
      reflScore >= foreScore + 8 &&
      reflScore >= perfScore + 8
    ) {
      archetypeId = "reflective_observer";
    } else if (adaptPct >= 58 && planPct <= 50) {
      archetypeId = "agile_improviser";
    } else if (srliIndex >= 61) {
      archetypeId = "competent_navigator";
    } else {
      archetypeId = "developing_explorer";
    }

    const arketipeMap = safeRubrik.arketipe_pembelajar || {};
    const learnerArchetype = arketipeMap[archetypeId] || {
      id: archetypeId,
      nama: "The Developing Explorer",
      julukan_id: "Penjelajah Strategi yang Sedang Bertumbuh",
      motto: "Konsistensi sistem mengubah potensi menjadi prestasi stabil.",
      karakter_inti: "Kapasitas strategi belajar Anda berada pada tahap berkembang.",
      kekuatan_khas: "Memiliki ruang pertumbuhan luas di seluruh dimensi.",
      titik_rawan: "Masih mudah terpengaruh dinamika lingkungan dan beban tugas.",
      pesan_psikolog: "Kunci 1-2 kebiasaan dasar secara konsisten selama 4 minggu ke depan."
    };

    // ========================================================================
    // 9. MATRIKS IDENTIFIKASI BOTTLENECK (8 POLA) & STATUS NON-BOTTLENECK
    // ========================================================================
    const bottleneckList = Array.isArray(safeRubrik.matriks_pola_bottleneck)
      ? safeRubrik.matriks_pola_bottleneck
      : [];
    const detectedBottlenecks = [];

    const pushBottleneck = (id, fallbackKeyword) => {
      const item = bottleneckList.find(
        b => b.id === id || (b.nama_pola && b.nama_pola.includes(fallbackKeyword))
      );
      if (item && !detectedBottlenecks.some(existing => existing.nama_pola === item.nama_pola)) {
        detectedBottlenecks.push(item);
      }
    };

    // Pola 1: The Planner without Execution
    if (planPct >= 65 && execPct <= 45) {
      pushBottleneck("planner_without_execution", "Planner");
    }
    // Pola 2: The Busy Doer without Direction
    if (execPct >= 65 && (goalPct <= 45 || planPct <= 45)) {
      pushBottleneck("busy_doer_without_direction", "Busy Doer");
    }
    // Pola 3: The Rigid Executor
    if (execPct >= 65 && adaptPct <= 45) {
      pushBottleneck("rigid_executor", "Rigid Executor");
    }
    // Pola 4: The Isolated Struggler
    if (helpPct <= 40 && (monPct <= 45 || evalPct <= 45)) {
      pushBottleneck("isolated_struggler", "Isolated Struggler");
    }
    // Pola 5: The Burnout Grinder
    if (execPct >= 65 && resPct <= 45) {
      pushBottleneck("burnout_grinder", "Burnout Grinder");
    }
    // Pola 6: The Passive Illusionist
    if (execPct >= 60 && monPct <= 45) {
      pushBottleneck("passive_illusionist", "Passive Illusionist");
    }
    // Pola 7: The Stagnant Loop
    if (evalPct <= 45 && adaptPct <= 45) {
      pushBottleneck("stagnant_loop", "Stagnant Loop");
    }
    // Pola 8: The Goal-Blind Drifter
    if (goalPct <= 45 && planPct <= 45) {
      pushBottleneck("goal_blind_drifter", "Goal-Blind Drifter");
    }

    const nonBnRubrik = safeRubrik.status_non_bottleneck || {};
    let nonBnKey = "moderat_merata";
    if (srliIndex >= 61) {
      nonBnKey = "harmonis_optimal";
    } else if (srliIndex <= 40) {
      nonBnKey = "hambatan_merata";
    }

    const nonBottleneckStatus = {
      key: nonBnKey,
      ...(nonBnRubrik[nonBnKey] || {
        judul: "Pola Moderat Tanpa Kebocoran Ekstrem",
        badge_type: "info",
        deskripsi: "Tidak terdeteksi ketimpangan parsial tajam antar dimensi.",
        saran: "Fokuskan perbaikan pada 2 dimensi terendah Anda secara bertahap."
      })
    };

    // ========================================================================
    // 10. SIMULASI PERILAKU DI 3 SKENARIO AKADEMIK NYATA
    // ========================================================================
    const skenarioRubrik = safeRubrik.simulasi_skenario_akademik || {};
    const scenarioOrder = ["belajar_harian", "tugas_deadline", "ujian_hots"];
    const defaultScenarioDims = {
      belajar_harian: ["Planning", "Resource Management", "Execution"],
      tugas_deadline: ["Goal Setting", "Execution", "Help-Seeking"],
      ujian_hots: ["Monitoring", "Evaluation", "Adaptation"]
    };

    const academicScenarios = scenarioOrder.map(key => {
      const cfg = skenarioRubrik[key] || {};
      const dims = Array.isArray(cfg.dimensi_penentu) ? cfg.dimensi_penentu : defaultScenarioDims[key];
      const avg = Math.round(
        dims.reduce((sum, d) => sum + (dimensionPercentages[d] || 0), 0) / (dims.length || 1)
      );

      let tier = "rendah";
      let tierLabel = "Rentan";
      if (avg >= 61) {
        tier = "tinggi";
        tierLabel = "Tangguh";
      } else if (avg >= 41) {
        tier = "sedang";
        tierLabel = "Fluktuatif";
      }

      const detail = cfg[tier] || {};
      return {
        id: key,
        judul: cfg.judul || key,
        dimensi_penentu: dims,
        skor_skenario: avg,
        tier: tier,
        tier_label: tierLabel,
        label_pola: detail.label_pola || "-",
        prediksi_perilaku: detail.prediksi_perilaku || "-",
        risiko_tersembunyi: detail.risiko_tersembunyi || "-",
        trik_penyelamat: detail.trik_penyelamat || "-"
      };
    });

    // ========================================================================
    // 11. REKOMENDASI METODE & TOOLKIT BELAJAR PERSONAL
    // ========================================================================
    const toolkitRubrik = safeRubrik.toolkit_belajar || {};
    const allMethods = Array.isArray(toolkitRubrik.metode_rekomendasi) ? toolkitRubrik.metode_rekomendasi : [];
    const allAvoids = Array.isArray(toolkitRubrik.kebiasaan_dihindari) ? toolkitRubrik.kebiasaan_dihindari : [];

    const lowest3Dims = sortedDesc.slice(-3).reverse().map(d => d.dimensi);
    const recommendedMethods = [];

    lowest3Dims.forEach(dimName => {
      const match = allMethods.find(
        m => Array.isArray(m.target_dimensi) && m.target_dimensi.includes(dimName)
      );
      if (match && !recommendedMethods.some(r => r.id === match.id)) {
        recommendedMethods.push({
          ...match,
          alasan_personal: `Dipilih untuk memperkuat dimensi ${dimName} (${dimensionPercentages[dimName]}%).`
        });
      }
    });

    // Tambahkan teknik pengayaan HOTS untuk peserta dengan skor global tinggi atau agar total 4 metode
    if (srliIndex >= 65 || recommendedMethods.length < 4) {
      const optimalMethod = allMethods.find(m => m.id === "interleaved_hots");
      if (optimalMethod && !recommendedMethods.some(r => r.id === optimalMethod.id)) {
        recommendedMethods.push({
          ...optimalMethod,
          alasan_personal: srliIndex >= 65
            ? "Dipilih untuk mengakselerasi penguasaan soal tingkat tinggi (HOTS)."
            : "Dipilih sebagai teknik penguat daya ingat jangka panjang setelah fondasi terbentuk."
        });
      }
    }

    const habitsToAvoid = [];
    const weakDimsForAvoid = sortedDesc
      .filter(d => d.percentage <= 60)
      .reverse()
      .map(d => d.dimensi);
    const targetAvoidDims = weakDimsForAvoid.length > 0 ? weakDimsForAvoid : lowest3Dims;

    allAvoids.forEach(habit => {
      const triggers = Array.isArray(habit.trigger_dimensi) ? habit.trigger_dimensi : [];
      if (triggers.some(t => targetAvoidDims.includes(t)) && habitsToAvoid.length < 3) {
        habitsToAvoid.push(habit);
      }
    });

    if (habitsToAvoid.length === 0 && allAvoids.length > 0) {
      habitsToAvoid.push(...allAvoids.slice(0, 2));
    }

    const personalizedToolkit = {
      metode_rekomendasi: recommendedMethods.slice(0, 4),
      kebiasaan_dihindari: habitsToAvoid.slice(0, 3)
    };

    // ========================================================================
    // 12. PETA JALAN TRANSFORMASI 4 MINGGU (30-Day Action Plan)
    // ========================================================================
    const roadmapTemplates = safeRubrik.template_roadmap_4_minggu || {};
    const isAccelerationMode = srliIndex >= 70 && detectedBottlenecks.length === 0 && bottom2[0].percentage >= 55;
    const tpl = isAccelerationMode
      ? (roadmapTemplates.mode_akselerasi || {})
      : (roadmapTemplates.mode_perbaikan || {});

    const gap1 = bottom2[0];
    const gap2 = bottom2[1] || bottom2[0];
    const primaryBn = detectedBottlenecks[0] || null;
    const topMethodNames = personalizedToolkit.metode_rekomendasi
      .slice(0, 2)
      .map(m => m.nama)
      .join(" & ");

    const week1Aksi = primaryBn && primaryBn.fokus_minggu_1
      ? `${primaryBn.fokus_minggu_1} Selain itu, latih dimensi ${gap1.judul_singkat}: ${gap1.micro_habit}`
      : `${gap1.aksi_mingguan} Mulai dengan kebiasaan mikro: ${gap1.micro_habit}`;

    const week2Aksi = isAccelerationMode
      ? `Terapkan metode ${topMethodNames || "Active Recall & Interleaved Practice"} pada mata pelajaran tersulit sambil memoles ${gap2.judul_singkat}: ${gap2.micro_habit}`
      : `Pertahankan kebiasaan Minggu 1, lalu tambahkan fokus ${gap2.judul_singkat}: ${gap2.aksi_mingguan}`;

    const roadmap4Weeks = {
      mode: isAccelerationMode ? "akselerasi" : "perbaikan",
      label_mode: isAccelerationMode
        ? "Mode Akselerasi & Pengayaan Performa Puncak"
        : "Mode Stabilisasi & Perbaikan Terarah",
      target_utama: [gap1.judul_singkat, gap2.judul_singkat],
      weeks: [
        {
          minggu: "Minggu 1",
          judul: tpl.minggu_1_judul || "Minggu 1: Stabilisasi & Pemutus Hambatan Utama",
          fokus: primaryBn
            ? `Memutus pola ${primaryBn.nama_pola} & mengangkat ${gap1.judul_singkat} (${gap1.percentage}%)`
            : `Mengangkat prioritas pertama: ${gap1.judul_singkat} (${gap1.percentage}%)`,
          aksi_konkret: week1Aksi,
          indikator_berhasil: `Konsisten menjalankan latihan mikro minimal 5 dari 7 hari tanpa terputus.`
        },
        {
          minggu: "Minggu 2",
          judul: tpl.minggu_2_judul || "Minggu 2: Membangun Ritme pada Prioritas Kedua",
          fokus: `Menguatkan prioritas kedua: ${gap2.judul_singkat} (${gap2.percentage}%)`,
          aksi_konkret: week2Aksi,
          indikator_berhasil: `Kebiasaan Minggu 1 tetap berjalan otomatis ditambah minimal 4 kali praktik ${gap2.judul_singkat}.`
        },
        {
          minggu: "Minggu 3",
          judul: tpl.minggu_3_judul || "Minggu 3: Integrasi Strategi & Uji Coba Nyata",
          fokus: `Penerapan Toolkit (${topMethodNames || "Metode Belajar Pilihan"}) pada mata pelajaran utama`,
          aksi_konkret: tpl.minggu_3_aksi || "Terapkan metode belajar rekomendasi pada mata pelajaran tersulit dan lakukan refleksi akhir pekan.",
          indikator_berhasil: `Memiliki catatan evaluasi tertulis atau skor latihan soal yang meningkat dibanding sebelum asesmen.`
        },
        {
          minggu: "Minggu 4",
          judul: tpl.minggu_4_judul || "Minggu 4: Evaluasi 30 Hari & Penguncian Sistem",
          fokus: `Kalibrasi progres menuju ambang mandiri (≥ 65%) pada ${gap1.judul_singkat} & ${gap2.judul_singkat}`,
          aksi_konkret: tpl.minggu_4_aksi || "Bandingkan ketepatan deadline, kualitas fokus, dan ketenangan belajar Anda dibanding 4 minggu lalu.",
          indikator_berhasil: `Sistem belajar harian terasa lebih ringan dijalankan tanpa ketergantungan pada SKS atau pengingat luar.`
        }
      ]
    };

    // ========================================================================
    // 13. PROTOKOL EXECUTIVE FUNCTION COACHING (Diperluas ke 4 Cut-Off)
    // ========================================================================
    const needExecutionCoaching = execPct < 45;
    const needMonitoringCoaching = monPct < 45;
    const needResourceCoaching = resPct < 45;
    const needHelpSeekingCoaching = helpPct < 45;

    const protoRubrik = safeRubrik.protokol_coaching_eksekutif || {};
    const protoDetailList = Array.isArray(protoRubrik.protokol_detail) ? protoRubrik.protokol_detail : [];

    const activeCoachingProtocols = protoDetailList
      .filter(p => (dimensionPercentages[p.dimensi] || 0) < (p.ambang_batas || 45))
      .map(p => ({
        ...p,
        skor_saat_ini: dimensionPercentages[p.dimensi] || 0
      }));

    // ========================================================================
    // 14. PANDUAN PENDAMPING (ORANG TUA / GURU / MENTOR)
    // ========================================================================
    const pendampingRubrik = safeRubrik.panduan_pendamping || {};
    let supportKey = "berkembang";
    if (srliIndex >= 61) {
      supportKey = "optimal_kompeten";
    } else if (srliIndex <= 40) {
      supportKey = "butuh_bantuan_kritis";
    }

    const supportGuide = {
      key: supportKey,
      ...(pendampingRubrik[supportKey] || {
        peran_ideal: "Partner Akuntabilitas & Penguat Konsistensi",
        lakukan: ["Dampingi penetapan target mingguan secara hangat dan suportif."],
        hindari: ["Hindari melabeli hambatan strategi sebagai kemalasan."]
      })
    };

    // ========================================================================
    // 15. NARASI SINTESIS PERSONAL ("CATATAN KONSULTASI PSIKOLOG")
    // ========================================================================
    const psychologistNarrative = this._buildPsychologistNarrative({
      userSession,
      srliIndex,
      estimatedTScore,
      matchedNorm,
      learnerArchetype,
      srlPhases,
      top2,
      bottom2,
      profileBalance,
      detectedBottlenecks
    });

    // ========================================================================
    // 16. RETURN OBJEK LENGKAP (Backward-Compatible + Modul Premium)
    // ========================================================================
    return {
      isInvalid: false,
      // Field inti lama (dipertahankan utuh)
      srliIndex,
      globalNorm: matchedNorm,
      rawScores,
      dimensionPercentages,
      dimensionLevels,
      dimensionRows,
      detectedBottlenecks,
      coachingFlags: {
        needExecutionCoaching,
        needMonitoringCoaching,
        needResourceCoaching,
        needHelpSeekingCoaching,
        execPct,
        monPct,
        resPct,
        helpPct
      },
      // Field premium baru v2.0
      estimatedTScore,
      responseValidity,
      profileBalance,
      learnerArchetype,
      psychologistNarrative,
      srlPhases,
      strengthsAndGaps: {
        top2,
        bottom2,
        bridgeStrategies
      },
      nonBottleneckStatus,
      academicScenarios,
      personalizedToolkit,
      roadmap4Weeks,
      activeCoachingProtocols,
      coachingMandiriRequirement: protoRubrik.persyaratan_kelas_mandiri ||
        "Targetkan skor dimensi Eksekusi dan Pemantauan Diri minimal Pdim ≥ 65% untuk kesiapan belajar otonom penuh.",
      supportGuide,
      psychologistSign: safeRubrik.psikolog_penanggung_jawab || {
        nama: "Tim Asesmen APACA",
        sipp: "-"
      }
    };
  },

  /**
   * Menghitung estimasi numerik T-Score yang selalu konsisten dengan
   * interval T-Score pada norma_kategorisasi_global di rubrik.json.
   */
  _estimateTScore(srliIndex) {
    const x = Math.max(0, Math.min(100, Number(srliIndex) || 0));
    if (x >= 81) return Math.round(63 + ((x - 81) / 19) * 12); // 63 .. 75
    if (x >= 61) return Math.round(55 + ((x - 61) / 19) * 7);  // 55 .. 62
    if (x >= 41) return Math.round(45 + ((x - 41) / 19) * 9);  // 45 .. 54
    if (x >= 21) return Math.round(37 + ((x - 21) / 19) * 7);  // 37 .. 44
    return Math.round(25 + (x / 20) * 11);                     // 25 .. 36
  },

  /**
   * Merangkai narasi sintesis personal ala catatan konsultasi psikolog senior
   * secara dinamis dari profil peserta.
   */
  _buildPsychologistNarrative(ctx) {
    const rawName = ctx.userSession && ctx.userSession.nama_lengkap
      ? String(ctx.userSession.nama_lengkap).trim()
      : "";
    const hasName = rawName && rawName !== "-";
    const sapaanAwal = hasName ? `Berdasarkan pemetaan menyeluruh terhadap profil belajar ${rawName}` : "Berdasarkan pemetaan menyeluruh terhadap profil belajar Anda";

    const top1 = ctx.top2[0];
    const top2 = ctx.top2[1];
    const gap1 = ctx.bottom2[0];
    const gap2 = ctx.bottom2[1];

    const p1 = `${sapaanAwal}, kapasitas regulasi belajar mandiri (SRLI) saat ini berada di angka ${ctx.srliIndex}% (Estimasi T-Score: ${ctx.estimatedTScore}) yang masuk kategori ${ctx.matchedNorm.kategori}. Pola kerja kognitif Anda paling dekat dengan arketipe "${ctx.learnerArchetype.nama}" (${ctx.learnerArchetype.julukan_id}). Secara struktural, mesin belajar Anda bekerja paling kuat pada ${ctx.srlPhases.strongest.judul} (${ctx.srlPhases.strongest.score}%) dengan modal keunggulan utama pada dimensi ${top1.judul_singkat} (${top1.percentage}%) dan ${top2.judul_singkat} (${top2.percentage}%).`;

    let bottleneckSentence = "";
    if (ctx.detectedBottlenecks.length > 0) {
      const bnNames = ctx.detectedBottlenecks.slice(0, 2).map(b => b.nama_pola).join(" serta ");
      bottleneckSentence = `Namun, kami mendeteksi adanya titik hambatan eksekutif berupa pola ${bnNames}, yang membuat sebagian usaha belajar Anda belum terkonversi maksimal menjadi hasil akademik.`;
    } else if (ctx.profileBalance.key === "spiky_timpang") {
      bottleneckSentence = `Meskipun tidak memicu pola bottleneck spesifik, rentang skor Anda tergolong timpang (selisih ${ctx.profileBalance.spread}% antara kekuatan tertinggi dan terlemah), sehingga kualitas hasil belajar mudah tertahan di titik terendah.`;
    } else if (ctx.srliIndex >= 61) {
      bottleneckSentence = `Kabar baiknya, tidak ditemukan kebocoran ekstrem pada siklus belajar Anda; stabilitas antar fase ini menjadi fondasi kuat untuk melesat ke tantangan akademik tingkat tinggi.`;
    } else {
      bottleneckSentence = `Tidak ada satu kebocoran tunggal yang berdiri sendiri, melainkan sinyal bahwa fondasi pada ${ctx.srlPhases.weakest.judul} (${ctx.srlPhases.weakest.score}%) perlu dibangun ulang secara bertahap.`;
    }

    const p2 = `${bottleneckSentence} Untuk mendapatkan lonjakan performa tercepat dalam 30 hari ke depan, hindari membenahi terlalu banyak hal sekaligus—pusatkan perhatian pada penguatan ${gap1.judul_singkat} (${gap1.percentage}%) dan ${gap2.judul_singkat} (${gap2.percentage}%). ${ctx.learnerArchetype.pesan_psikolog}`;

    return {
      paragraf_1: p1,
      paragraf_2: p2
    };
  },

  /**
   * Menyusun Payload dan Mengirimkan Hasil Rekap ke Google Sheets via GAS
   * (Dipertahankan 100% kompatibel dengan struktur kolom Sheets yang sudah berjalan)
   */
  async sendRekapToGAS(answers, userSession, evaluationResult) {
    if (evaluationResult.isInvalid) return;

    const dimStr = Object.entries(evaluationResult.dimensionPercentages)
      .map(([d, p]) => `${d}: ${p}%`)
      .join(" | ");

    const now = new Date();
    const formattedTimestamp = now.getFullYear() + "-" +
      String(now.getMonth() + 1).padStart(2, "0") + "-" +
      String(now.getDate()).padStart(2, "0") + " " +
      String(now.getHours()).padStart(2, "0") + ":" +
      String(now.getMinutes()).padStart(2, "0") + ":" +
      String(now.getSeconds()).padStart(2, "0");

    const payload = {
      timestamp: formattedTimestamp,
      kode_akses: userSession.kode_akses || "-",
      nama_lengkap: userSession.nama_lengkap || "-",
      asal_instansi: userSession.asal_instansi || "Sekolah / Perguruan Tinggi",
      daerah: `${userSession.asal_kabupaten || ""}, ${userSession.asal_provinsi || ""}`.replace(/^,\s*|\s*,\s*$/g, "") || "Umum",
      kode_modul: "KS11",
      skor_mentah: `SRLI: ${evaluationResult.srliIndex}%`,
      standard_score: dimStr,
      kategori_hasil: `${evaluationResult.globalNorm.kategori} ${evaluationResult.detectedBottlenecks.length > 0 ? "[BOTTLENECK DETECTED]" : ""}`.trim(),
      raw_answers: JSON.stringify(answers)
    };

    try {
      fetch(REKAP_GAS_ENDPOINT, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      console.log("Sistem Rekap KS11: Data pengerjaan LSI berhasil terkirim.");
    } catch (error) {
      console.error("Sistem Rekap Error KS11:", error);
    }
  }
};
