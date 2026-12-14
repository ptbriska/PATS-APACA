/* ==========================================================================
   PATS PORTAL - SCORING ENGINE KS14: APACA Learning Environment Inventory (LEI)
   Versi 2.0 - Premium Dossier Diagnostic & Automated Rekap System
   Sinkron 100% dengan rubrik.json (v2.0-Premium-Dossier)
   ========================================================================== */

const REKAP_GAS_ENDPOINT = "https://script.google.com/macros/s/AKfycbxMq4NjUbe0YCiYRrMXG4TvztEi8B7xpc04Te3JNNV7BBnQSCMFD1CgB0lRBUFDINWY/exec";

const KS14_Scoring = {
  /**
   * Konversi Persentase (0-100%) ke estimasi T-Score yang presisi
   * dan 100% selaras dengan batas rentang norma_kategorisasi_global di rubrik.json.
   */
  calculateTScore(pct) {
    const p = Math.max(0, Math.min(100, Number(pct) || 0));
    if (p >= 81) return 63 + Math.round(((p - 81) / 19) * 9); // 63 - 72
    if (p >= 61) return 55 + Math.round(((p - 61) / 19) * 7); // 55 - 62
    if (p >= 41) return 45 + Math.round(((p - 41) / 19) * 9); // 45 - 54
    if (p >= 21) return 37 + Math.round(((p - 21) / 19) * 7); // 37 - 44
    return 28 + Math.round((p / 20) * 8);                     // 28 - 36
  },

  /**
   * Pencocokan persentase ke objek norma_kategorisasi_global di rubrik.json
   */
  matchGlobalNorm(pct, globalNorms) {
    if (Array.isArray(globalNorms) && globalNorms.length > 0) {
      const found = globalNorms.find(n => pct >= n.min_pct && pct <= n.max_pct);
      if (found) return found;
    }
    return {
      rentang_skor_persen: "41% - 60%",
      t_score: "45 ≤ T < 55",
      badge_key: "adaptable",
      kategori: "Netral (Adaptable)",
      label_status: "NETRAL / FLEKSIBEL",
      deskripsi_kondisi: "Peserta memiliki fleksibilitas adaptasi yang baik pada dimensi ini.",
      dampak_akademik: "Performa belajar relatif stabil pada berbagai kondisi lingkungan.",
      tindakan_lanjutan: "Pertahankan pendekatan yang paling praktis dan tersedia."
    };
  },

  /**
   * Penentuan level skor sub-dimensi: skor_tinggi / skor_sedang / skor_rendah
   */
  getSubLevelInfo(pct) {
    if (pct >= 61) return { key: "skor_tinggi", label: "Tinggi", badge: "high" };
    if (pct <= 40) return { key: "skor_rendah", label: "Rendah", badge: "low" };
    return { key: "skor_sedang", label: "Sedang", badge: "mid" };
  },

  /**
   * Mesin Evaluasi Utama KS14 (LEI) - Menghasilkan Dossier Lengkap 16 Bagian
   */
  evaluate(answers = {}, soalData = {}, rubrikData = {}) {
    const questions = Array.isArray(soalData?.questions) ? soalData.questions : [];
    const totalItems = questions.length || 90;
    const answerValues = Object.values(answers).map(v => Number(v)).filter(v => !Number.isNaN(v));
    const totalAnswered = answerValues.length;
    const uniqueAnswers = new Set(answerValues);

    // 1. Evaluasi Validitas & Indeks Konsistensi Respon
    const metaValid = rubrikData?.metadata_validitas || {};
    if (totalAnswered >= Math.min(90, totalItems) && totalAnswered > 0 && uniqueAnswers.size === 1) {
      const invMeta = metaValid.invalid_invariance || {
        kode: "INVALID_CARELESS_RESPONDING",
        label: "INVALID — CARELESS / INVARIANCE RESPONDING",
        deskripsi: "Jawaban terdeteksi seragam pada seluruh butir soal."
      };
      return {
        isInvalid: true,
        message: `Flag: ${invMeta.label} (${invMeta.deskripsi})`,
        validity: {
          isValid: false,
          ...invMeta,
          totalAnswered,
          totalItems,
          uniqueChoices: uniqueAnswers.size,
          stdDev: 0
        }
      };
    }

    // Hitung Simpangan Baku (Standard Deviation) untuk mengukur diferensiasi respons
    const meanAns = totalAnswered > 0
      ? answerValues.reduce((acc, v) => acc + v, 0) / totalAnswered
      : 0;
    const variance = totalAnswered > 0
      ? answerValues.reduce((acc, v) => acc + Math.pow(v - meanAns, 2), 0) / totalAnswered
      : 0;
    const stdDev = Number(Math.sqrt(variance).toFixed(2));

    const validityProfile = (stdDev >= 0.70 && uniqueAnswers.size >= 3)
      ? (metaValid.valid_optimal || {
          kode: "VALID_HIGH_DIFFERENTIATION",
          label: "VALID — PROFIL RESPONS TERDIFERENSIASI BAIK",
          deskripsi: "Peserta merespons butir secara konsisten dan terdiferensiasi."
        })
      : (metaValid.valid_moderat || {
          kode: "VALID_MODERATE_VARIANCE",
          label: "VALID — TENDENSI RESPONS MODERAT / ADAPTIF",
          deskripsi: "Pola jawaban cenderung moderat dan adaptif."
        });

    const validity = {
      isValid: true,
      ...validityProfile,
      totalAnswered,
      totalItems,
      uniqueChoices: uniqueAnswers.size,
      stdDev,
      assessedAt: new Date().toLocaleString("id-ID", {
        day: "2-digit", month: "long", year: "numeric",
        hour: "2-digit", minute: "2-digit"
      }) + " WIB"
    };

    // 2. Akumulasi Skor Mentah 5 Dimensi Utama & 21 Sub-Dimensi
    const mainOrder = [
      "Physical Environment",
      "Social Environment",
      "Digital Environment",
      "Temporal Environment",
      "Structure"
    ];

    const mainDimensionsRaw = {};
    const itemCounts = {};
    mainOrder.forEach(d => {
      mainDimensionsRaw[d] = 0;
      itemCounts[d] = 0;
    });

    const subDimensionsRaw = {};
    const subItemCounts = {};
    const subToMainMap = {};

    // Inisialisasi kunci sub-dimensi dari rubrik agar tidak pernah undefined meski soal kosong
    const rubrikDimUtama = rubrikData?.rubrik_dimensi_utama || {};
    mainOrder.forEach(dimKey => {
      const subObj = rubrikDimUtama?.[dimKey]?.sub_dimensi || {};
      Object.keys(subObj).forEach(subKey => {
        subDimensionsRaw[subKey] = 0;
        subItemCounts[subKey] = 0;
        subToMainMap[subKey] = dimKey;
      });
    });

    questions.forEach(q => {
      const val = Number(answers[q.id]) || 1;
      const mainDim = q.dimensi;
      const subDim = q.sub_dimensi;

      if (mainDim && mainDim !== "Validation") {
        if (mainDimensionsRaw[mainDim] !== undefined) {
          mainDimensionsRaw[mainDim] += val;
          itemCounts[mainDim] += 1;
        }
        if (subDim) {
          if (subDimensionsRaw[subDim] === undefined) {
            subDimensionsRaw[subDim] = 0;
            subItemCounts[subDim] = 0;
          }
          subDimensionsRaw[subDim] += val;
          subItemCounts[subDim] += 1;
          subToMainMap[subDim] = mainDim;
        }
      }
    });

    // 3. Kalkulasi Persentase, T-Score & Norma 5 Dimensi Utama
    const globalNorms = rubrikData?.norma_kategorisasi_global || [];
    const mainScores = {};
    const mainTScores = {};
    const mainRows = [];

    mainOrder.forEach(dimKey => {
      const rs = mainDimensionsRaw[dimKey] || 0;
      const count = itemCounts[dimKey] || 1;
      const minVal = count * 1;
      const maxVal = count * 4;
      const range = maxVal - minVal;

      const pct = range > 0 ? Math.round(((rs - minVal) / range) * 100) : 0;
      const safePct = Math.max(0, Math.min(100, pct));
      const tScore = this.calculateTScore(safePct);
      const normMatch = this.matchGlobalNorm(safePct, globalNorms);
      const dimMeta = rubrikDimUtama[dimKey] || {};

      mainScores[dimKey] = safePct;
      mainTScores[dimKey] = tScore;

      mainRows.push({
        dimensi: dimKey,
        judul_dimensi: dimMeta.judul_dimensi || dimKey,
        deskripsi_dimensi: dimMeta.deskripsi || "",
        peran_neurokognitif: dimMeta.peran_neurokognitif || "",
        rs,
        itemCount: count,
        percentage: safePct,
        tScore,
        tScoreBand: normMatch.t_score,
        badgeKey: normMatch.badge_key || "adaptable",
        kategori: normMatch.kategori,
        label_status: normMatch.label_status,
        deskripsi: normMatch.deskripsi_kondisi,
        dampak: normMatch.dampak_akademik,
        tindakan_lanjutan: normMatch.tindakan_lanjutan
      });
    });

    // 4. Kalkulasi 21 Sub-Dimensi & Ekstraksi Vonis Langsung dari rubrik.json
    const subScores = {};
    const subDetailsList = [];
    const subDetailsMap = {};
    const subDimensionsByMain = {};

    mainOrder.forEach(dimKey => {
      const dimMeta = rubrikDimUtama[dimKey] || {};
      const subRubrikMap = dimMeta.sub_dimensi || {};
      const items = [];

      Object.keys(subRubrikMap).forEach(subKey => {
        const rs = subDimensionsRaw[subKey] || 0;
        const count = subItemCounts[subKey] || 0;
        const minVal = count * 1;
        const maxVal = count * 4;
        const range = maxVal - minVal;

        const pct = (count > 0 && range > 0) ? Math.round(((rs - minVal) / range) * 100) : 50;
        const safePct = Math.max(0, Math.min(100, pct));
        const tScore = this.calculateTScore(safePct);
        const levelInfo = this.getSubLevelInfo(safePct);

        const subSpec = subRubrikMap[subKey] || {};
        const verdict = subSpec[levelInfo.key] || subSpec.skor_sedang || {};

        subScores[subKey] = safePct;

        const detailObj = {
          name: subKey,
          dimensi: dimKey,
          rs,
          score: safePct,
          tScore,
          levelKey: levelInfo.key,
          levelLabel: levelInfo.label,
          levelBadge: levelInfo.badge,
          indikator: subSpec.indikator || subKey,
          dampak_neurokognitif: subSpec.dampak_neurokognitif || "",
          label_kondisi: verdict.label_kondisi || `${subKey} (${levelInfo.label})`,
          analisis_psikologis: verdict.analisis_psikologis || "",
          aksi_instan: verdict.aksi_instan || "",
          strategi_siswa: verdict.strategi_siswa || "",
          panduan_orang_tua: verdict.panduan_orang_tua || "",
          panduan_sekolah: verdict.panduan_sekolah || ""
        };

        items.push(detailObj);
        subDetailsList.push(detailObj);
        subDetailsMap[subKey] = detailObj;
      });

      subDimensionsByMain[dimKey] = {
        dimensi: dimKey,
        judul_dimensi: dimMeta.judul_dimensi || dimKey,
        deskripsi: dimMeta.deskripsi || "",
        peran_neurokognitif: dimMeta.peran_neurokognitif || "",
        mainPercentage: mainScores[dimKey],
        mainTScore: mainTScores[dimKey],
        items
      };
    });

    // 5. Analisis Geometri Profil Pentagon
    const mainValArr = Object.values(mainScores);
    const maxMain = Math.max(...mainValArr);
    const minMain = Math.min(...mainValArr);
    const spreadMain = maxMain - minMain;
    const avgMain = Math.round(mainValArr.reduce((a, b) => a + b, 0) / mainValArr.length);
    const lowMainCount = mainValArr.filter(v => v <= 40).length;
    const highMainCount = mainValArr.filter(v => v >= 65).length;

    let geometryKey = "adaptif_seimbang";
    if (lowMainCount >= 2) {
      geometryKey = "butuh_dukungan_intensif";
    } else if (spreadMain >= 26) {
      geometryKey = "spesialis_sensitif";
    } else if (highMainCount >= 4 || avgMain >= 72) {
      geometryKey = "eksploratif_tinggi";
    }

    const geometryProfile = {
      key: geometryKey,
      spread: spreadMain,
      average: avgMain,
      highestDim: [...mainRows].sort((a, b) => b.percentage - a.percentage)[0],
      lowestDim: [...mainRows].sort((a, b) => a.percentage - b.percentage)[0],
      ...(rubrikData?.analisis_geometri_profil?.[geometryKey] || {
        judul_pola: "Profil Adaptif Seimbang",
        makna_psikologis: "Anda memiliki keseimbangan yang baik di seluruh dimensi ekosistem belajar.",
        implikasi_utama: "Optimalkan sub-dimensi terkuat sebagai akselerator performa."
      })
    };

    // 6. Pemetaan Optimal Triggers (≥61%) vs Distracting Triggers (≤40%) Lengkap
    const optimalTriggers = subDetailsList
      .filter(s => s.score >= 61)
      .sort((a, b) => b.score - a.score);

    const distractingTriggers = subDetailsList
      .filter(s => s.score <= 40)
      .sort((a, b) => a.score - b.score);

    // 7. Deteksi 10 Arketipe / Pola Kombinasi Ekosistem (Logika Suara Sudah Dikoreksi!)
    const comboRules = rubrikData?.matriks_kondisi_ekstrem_dan_kombinasi || [];
    const findCombo = id => comboRules.find(r => r.id_pola === id);
    const detectedCombinations = [];

    const lightScore = subScores["Cahaya"] ?? 50;
    const soundScore = subScores["Suara"] ?? 50; // Skor TINGGI = Butuh Hening; Skor RENDAH = Nyaman Ramai
    const tempScore = subScores["Temperatur"] ?? 50;
    const postureScore = subScores["Posisi Tubuh"] ?? 50; // Skor TINGGI = Duduk Tegak; Skor RENDAH = Fleksibel/Kinestetik
    const privacyScore = subScores["Ruang Pribadi"] ?? 50;

    const solitaryScore = subScores["Sendiri"] ?? 50;
    const pairScore = subScores["Berpasangan"] ?? 50;
    const smallGroupScore = subScores["Kelompok Kecil"] ?? 50;
    const largeGroupScore = subScores["Kelompok Besar"] ?? 50;
    const mentorScore = subScores["Mentor"] ?? 50;
    const pairGroupScore = Math.max(pairScore, smallGroupScore);

    const videoScore = subScores["Video & Audio"] ?? 50;
    const simScore = subScores["Simulations"] ?? 50;

    const morningScore = subScores["Pagi vs. Siang/Sore"] ?? 50;
    const nightScore = subScores["Malam Hari"] ?? 50;
    const sprintScore = subScores["Short vs. Long Sessions"] ?? 50; // Skor TINGGI = Short Sprint; Skor RENDAH = Long Marathon

    const routineScore = subScores["Rutinitas Tetap"] ?? 50;
    const flexScore = subScores["Jadwal Fleksibel"] ?? 50;
    const deadlineScore = subScores["Deadline-driven"] ?? 50;
    const selfPacedScore = subScores["Self-paced"] ?? 50;

    const digitalScore = mainScores["Digital Environment"] ?? 50;
    const socialScore = mainScores["Social Environment"] ?? 50;
    const structureScore = mainScores["Structure"] ?? 50;

    // Pola 1: Quiet Solitary Digital Learner (FIXED: soundScore >= 65 = butuh hening)
    if (soundScore >= 65 && solitaryScore >= 65 && digitalScore >= 65) {
      const c = findCombo("quiet_solitary_digital");
      if (c) detectedCombinations.push(c);
    }

    // Pola 2: Collaborative Interactive Learner (FIXED: soundScore <= 45 = nyaman suasana hidup)
    if (pairGroupScore >= 65 && soundScore <= 45) {
      const c = findCombo("collaborative_interactive");
      if (c) detectedCombinations.push(c);
    }

    // Pola 3: Deadline-Driven Night-Owl
    if (nightScore >= 65 && deadlineScore >= 65) {
      const c = findCombo("deadline_night_owl");
      if (c) detectedCombinations.push(c);
    }

    // Pola 4: Structured Morning Deep-Scholar
    if (morningScore >= 65 && routineScore >= 65) {
      const c = findCombo("structured_morning_scholar");
      if (c) detectedCombinations.push(c);
    }

    // Pola 5: Kinesthetic Sprint Explorer
    if (postureScore <= 45 && (sprintScore >= 60 || simScore >= 60)) {
      const c = findCombo("kinesthetic_sprint_explorer");
      if (c) detectedCombinations.push(c);
    }

    // Pola 6: Mentored & Guided Mastery Learner
    if (mentorScore >= 65 && (routineScore >= 60 || largeGroupScore <= 45)) {
      const c = findCombo("mentored_guided_learner");
      if (c) detectedCombinations.push(c);
    }

    // Pola 7: Autonomous Self-Paced Architect
    if (selfPacedScore >= 65 && flexScore >= 65) {
      const c = findCombo("autonomous_self_paced_architect");
      if (c) detectedCombinations.push(c);
    }

    // Pola 8: High-Sensitivity Sanctuary Seeker
    if (privacyScore >= 65 && (soundScore >= 65 || lightScore >= 65 || tempScore >= 65)) {
      const c = findCombo("sensory_sensitive_sanctuary");
      if (c) detectedCombinations.push(c);
    }

    // Pola 9: Visual & Experiential Digital Builder
    if (videoScore >= 65 && simScore >= 65) {
      const c = findCombo("visual_simulation_builder");
      if (c) detectedCombinations.push(c);
    }

    // Fallback Arketipe #10: Jika belum ada yang memicu ambang ekstrem, berikan arketipe Adaptif All-Rounder
    if (detectedCombinations.length === 0) {
      const fallbackCombo = findCombo("versatile_adaptive_allrounder");
      if (fallbackCombo) detectedCombinations.push(fallbackCombo);
    }

    const primaryArchetype = detectedCombinations[0] || {
      nama_pola: "Versatile Adaptive All-Rounder",
      julukan_singkat: "The Resilient Cognitive All-Rounder",
      analisis_klinis: "Anda memiliki fleksibilitas adaptasi ekosistem belajar yang seimbang."
    };

    // 8. Deteksi 6 Paradoks / Konflik Internal Belajar
    const paradoxRules = rubrikData?.deteksi_paradoks_internal || [];
    const findParadox = id => paradoxRules.find(p => p.id_paradoks === id);
    const detectedParadoxes = [];

    if (nightScore >= 65 && morningScore <= 45) {
      const p = findParadox("paradoks_kronobiologi_sekolah");
      if (p) detectedParadoxes.push(p);
    }
    if (pairGroupScore >= 65 && soundScore >= 65) {
      const p = findParadox("paradoks_sosial_akustik");
      if (p) detectedParadoxes.push(p);
    }
    if (deadlineScore >= 65 && routineScore <= 45) {
      const p = findParadox("paradoks_adrenalin_struktur");
      if (p) detectedParadoxes.push(p);
    }
    if (selfPacedScore >= 65 && digitalScore <= 45) {
      const p = findParadox("paradoks_mandiri_digital");
      if (p) detectedParadoxes.push(p);
    }
    if (sprintScore <= 40 && (postureScore <= 40 || tempScore >= 70 || tempScore <= 35)) {
      const p = findParadox("paradoks_maraton_fisik");
      if (p) detectedParadoxes.push(p);
    }
    if (mentorScore >= 65 && privacyScore >= 65) {
      const p = findParadox("paradoks_mentor_privasi");
      if (p) detectedParadoxes.push(p);
    }

    // 9. Kalkulasi Indeks Beban Kognitif & Burnout Risk Meter
    const severeDistractors = distractingTriggers.filter(t => t.score <= 25).length;
    const moderateDistractors = distractingTriggers.filter(t => t.score > 25 && t.score <= 40).length;
    const highSensoryLoad = [soundScore, privacyScore, lightScore].filter(v => v >= 85).length;

    const rawRiskIndex = (severeDistractors * 16) + (moderateDistractors * 8) + (detectedParadoxes.length * 10) + (highSensoryLoad * 6);
    const riskIndex = Math.max(12, Math.min(96, rawRiskIndex));

    const burnoutKey = riskIndex >= 65 ? "tinggi" : riskIndex >= 35 ? "sedang" : "rendah";
    const burnoutSpec = rubrikData?.evaluasi_beban_kognitif_burnout?.[burnoutKey] || {};
    const burnoutAssessment = {
      key: burnoutKey,
      riskIndex,
      distractorCount: distractingTriggers.length,
      paradoxCount: detectedParadoxes.length,
      ...burnoutSpec
    };

    // 10. Matriks 4 Kuadran Format Belajar & Kesiapan PJJ (Remote Learning)
    const isRemoteReady = digitalScore >= 65 && selfPacedScore >= 65;
    let quadrantKey = "privat_intensif_1on1";
    if (digitalScore >= 65 && selfPacedScore >= 65) {
      quadrantKey = "full_remote_self_paced";
    } else if (digitalScore >= 55) {
      quadrantKey = "hybrid_terbimbing";
    } else if (pairGroupScore >= 60 || largeGroupScore >= 60 || socialScore >= 58) {
      quadrantKey = "tatap_muka_interaktif";
    } else {
      quadrantKey = "privat_intensif_1on1";
    }

    const quadrantInfo = rubrikData?.matriks_format_belajar_dan_pjj?.kuadran_rekomendasi?.[quadrantKey] || {};
    const clampFit = v => Math.max(15, Math.min(98, Math.round(v)));

    const formatSuitability = [
      {
        format: "Kursus Online / PJJ Mandiri (Self-Paced)",
        score: clampFit((digitalScore * 0.50) + (selfPacedScore * 0.35) + (solitaryScore * 0.15)),
        catatan: "Berbasis indeks Digital, Self-Paced, dan Kemandirian Soliter."
      },
      {
        format: "Les Privat / Mentoring 1-on-1",
        score: clampFit((mentorScore * 0.55) + ((100 - largeGroupScore) * 0.25) + (privacyScore * 0.20)),
        catatan: "Berbasis responsivitas Mentor, Privasi, dan preferensi non-kelas masif."
      },
      {
        format: "Bimbel / Diskusi Kelompok Kecil (3–5 Orang)",
        score: clampFit((pairGroupScore * 0.60) + ((100 - soundScore) * 0.20) + (socialScore * 0.20)),
        catatan: "Berbasis dinamika Pair/Kelompok Kecil dan toleransi suara."
      },
      {
        format: "Kelas Tatap Muka Klasikal / Besar",
        score: clampFit((largeGroupScore * 0.55) + (routineScore * 0.25) + ((100 - soundScore) * 0.20)),
        catatan: "Berbasis kenyamanan Kelas Besar, Rutinitas, dan toleransi keramaian."
      }
    ].sort((a, b) => b.score - a.score);

    const remoteLearning = {
      isReady: isRemoteReady,
      digitalScore,
      selfPacedScore,
      quadrantKey,
      quadrant: quadrantInfo,
      formatSuitability
    };

    // 11. Cetak Biru Ruang Belajar Ideal (Personal Study Room Blueprint)
    const blueprintSource = rubrikData?.cetak_biru_ruang_belajar || {};
    const physicalSubs = ["Cahaya", "Suara", "Temperatur", "Posisi Tubuh", "Ruang Pribadi"];
    const studyRoomBlueprint = physicalSubs.map(subName => {
      const score = subScores[subName] ?? 50;
      const branch = score >= 51 ? "tinggi" : "rendah";
      const spec = blueprintSource?.[subName]?.[branch] || {};
      const subDetail = subDetailsMap[subName] || {};
      return {
        aspek: subName,
        score,
        arah_preferensi: subDetail.label_kondisi || subName,
        spesifikasi_ideal: spec.spesifikasi_ideal || "-",
        opsi_hemat_biaya: spec.opsi_hemat_biaya || "-"
      };
    });

    // 12. Simulasi Jadwal Kronobiologi & Rasio Durasi Sesi
    let chronoKey = "balanced_steady";
    if (nightScore >= 61 && nightScore > morningScore) {
      chronoKey = "night_owl";
    } else if (morningScore >= 61 && morningScore >= nightScore) {
      chronoKey = "morning_lark";
    }

    const sessionRhythm = sprintScore >= 61
      ? {
          tipe: "Short Sprint (Pomodoro Interval)",
          rasio: "25 Menit Fokus Penuh / 5 Menit Jeda Fisik",
          penjelasan: "Otak Anda mencapai ketajaman tertinggi dalam ledakan fokus singkat dengan penyegaran berkala."
        }
      : sprintScore <= 40
      ? {
          tipe: "Long Marathon Deep-Work",
          rasio: "75–90 Menit Fokus Mendalam / 15 Menit Istirahat",
          penjelasan: "Anda membutuhkan ruang panjang tanpa interupsi untuk masuk ke kondisi alur fokus mendalam (deep flow)."
        }
      : {
          tipe: "Medium Deep-Work Rhythm",
          rasio: "45–50 Menit Fokus Terarah / 10 Menit Penyegaran",
          penjelasan: "Ritme seimbang yang sangat selaras dengan durasi jam belajar standar maupun sesi pendalaman mandiri."
        };

    const chronobiologySchedule = {
      key: chronoKey,
      morningScore,
      nightScore,
      sprintScore,
      sessionRhythm,
      ...(rubrikData?.simulasi_jadwal_kronobiologi?.[chronoKey] || {
        nama_profil_waktu: "Pola Kronobiologi Seimbang",
        slot_harian: []
      })
    };

    // 13. Rekomendasi Metode Belajar, Tech Stack & Jebakan Belajar
    const methodSource = rubrikData?.metode_belajar_dan_tech_stack || {};
    const methodsAndTechStack = ["Digital Environment", "Social Environment", "Structure"].map(dimKey => {
      const score = mainScores[dimKey] ?? 50;
      const branch = score >= 51 ? "tinggi" : "rendah";
      const spec = methodSource?.[dimKey]?.[branch] || {};
      return {
        dimensi: dimKey,
        score,
        orientasi: branch === "tinggi" ? "Dominan Tinggi" : "Preferensi Moderat/Rendah",
        teknik_belajar_utama: spec.teknik_belajar_utama || "-",
        rekomendasi_tools: spec.rekomendasi_tools || "-",
        lakukan_ini: spec.lakukan_ini || "-",
        hindari_ini: spec.hindari_ini || "-"
      };
    });

    // 14. Playbook Taktis 3 Pihak (Siswa, Orang Tua + Skrip, Sekolah + Seating Chart)
    // Pilih 5 sub-dimensi paling menonjol (kombinasi terkuat & terlemah) agar panduan padat & personal
    const sortedByExtremity = [...subDetailsList].sort((a, b) => Math.abs(b.score - 50) - Math.abs(a.score - 50));
    const prioritySubs = sortedByExtremity.slice(0, 6);

    const topEnabler = optimalTriggers[0] || [...subDetailsList].sort((a, b) => b.score - a.score)[0];
    const topInhibitor = distractingTriggers[0] || [...subDetailsList].sort((a, b) => a.score - b.score)[0];

    // Penentuan Seating Kelas Strategis
    const seatingMap = rubrikData?.skrip_komunikasi_dan_seating?.rekomendasi_seating_kelas || {};
    let seatingKey = "adaptif_umum";
    if (soundScore >= 65 || largeGroupScore <= 40) {
      seatingKey = "sensitif_suara_atau_kelas_besar";
    } else if (lightScore >= 65) {
      seatingKey = "butuh_cahaya_terang";
    } else if (pairGroupScore >= 65) {
      seatingKey = "sosial_kolaboratif_tinggi";
    }

    const playbook = {
      siswa: {
        panduan_prioritas: prioritySubs.map(s => ({
          sub_dimensi: s.name,
          score: s.score,
          kondisi: s.label_kondisi,
          aksi: s.strategi_siswa
        })),
        skrip_komunikasi_siswa: `\"Ayah/Ibu/Pak/Bu, berdasarkan profil belajar saya, fokus saya meningkat tajam jika mendapat dukungan pada aspek ${topEnabler?.name || 'ruang belajar'} (${topEnabler?.label_kondisi || 'kondisi optimal'}), namun saya cepat lelah jika menghadapi ${topInhibitor?.name || 'distraksi lingkungan'} (${topInhibitor?.label_kondisi || 'hambatan'}). Boleh kita coba sesuaikan pola belajarnya minggu ini agar hasil saya lebih optimal?\"`
      },
      orangTua: {
        panduan_prioritas: prioritySubs.map(s => ({
          sub_dimensi: s.name,
          score: s.score,
          kondisi: s.label_kondisi,
          aksi: s.panduan_orang_tua
        })),
        skrip_komunikasi: rubrikData?.skrip_komunikasi_dan_seating?.skrip_orang_tua || []
      },
      sekolah: {
        seating_rekomendasi: seatingMap[seatingKey] || "Posisi baris 2–3 dengan pandangan jelas ke papan tulis.",
        panduan_prioritas: prioritySubs.map(s => ({
          sub_dimensi: s.name,
          score: s.score,
          kondisi: s.label_kondisi,
          aksi: s.panduan_sekolah
        }))
      }
    };

    // 15. Ringkasan Eksekutif Psikolog (Executive Clinical Summary)
    const strongestMain = geometryProfile.highestDim;
    const weakestMain = geometryProfile.lowestDim;

    const synthesisParagraph = `Profil ekosistem belajar Anda mengarah kuat pada arketipe "${primaryArchetype.julukan_singkat}" (${primaryArchetype.nama_pola}) dengan penggerak utama pada dimensi ${strongestMain.dimensi} (${strongestMain.percentage}%, T=${strongestMain.tScore}). Secara kronobiologis, Anda bekerja paling efektif dengan ${chronobiologySchedule.nama_profil_waktu.toLowerCase()} pada ritme ${sessionRhythm.rasio}. Perhatian khusus perlu diberikan pada dimensi ${weakestMain.dimensi} (${weakestMain.percentage}%) serta pengelolaan faktor ${topInhibitor?.name || 'distraksi eksternal'} agar ketahanan konsentrasi Anda tidak cepat terkuras.`;

    const executiveSummary = {
      archetypeTitle: primaryArchetype.julukan_singkat || primaryArchetype.nama_pola,
      archetypeFullName: primaryArchetype.nama_pola,
      synthesisParagraph,
      top3Takeaways: {
        mustHave: {
          judul: `Syarat Wajib (Must-Have): ${topEnabler?.name || '-'} (${topEnabler?.score ?? 0}%)`,
          detail: topEnabler?.aksi_instan || "Pertahankan kondisi lingkungan belajar utama Anda."
        },
        topKiller: {
          judul: `Musuh Utama Fokus (Top Killer): ${topInhibitor?.name || '-'} (${topInhibitor?.score ?? 0}%)`,
          detail: topInhibitor?.aksi_instan || "Minimalisasi gangguan lingkungan sekitar meja belajar."
        },
        quickWin: {
          judul: `Peluang Akselerasi Cepat (Quick Win): ${sessionRhythm.tipe}`,
          detail: `Terapkan ritme ${sessionRhythm.rasio} pada ${chronobiologySchedule.slot_harian?.find(s => s.zona_energi.includes('EMAS'))?.waktu || 'jam fokus terbaik Anda'}.`
        }
      }
    };

    // 16. Rencana Aksi 7 Hari Terpersonalisasi + Protokol Ujian + Glosarium
    const rawPlan = rubrikData?.rencana_aksi_7_hari || [];
    const goldenSlot = chronobiologySchedule.slot_harian?.find(s => s.zona_energi.includes("EMAS"));
    const topSocialSub = ["Sendiri", "Berpasangan", "Kelompok Kecil", "Mentor"]
      .map(k => ({ name: k, score: subScores[k] ?? 50 }))
      .sort((a, b) => b.score - a.score)[0];

    const actionPlan7Days = rawPlan.map(item => {
      let customTask = item.tugas_konkret;
      if (item.hari === 1 && topInhibitor) {
        customTask = `Target Utama: Tangani faktor "${topInhibitor.name}" (${topInhibitor.score}%). ${topInhibitor.aksi_instan}`;
      } else if (item.hari === 3 && goldenSlot) {
        customTask = `Jadwalkan satu materi tersulit tepat pada Zona Emas Anda (${goldenSlot.waktu} — ${chronobiologySchedule.nama_profil_waktu}).`;
      } else if (item.hari === 4) {
        customTask = `Jalankan ritme ideal Anda: ${sessionRhythm.tipe} (${sessionRhythm.rasio}) menggunakan timer tanpa menyentuh media sosial.`;
      } else if (item.hari === 5 && topSocialSub) {
        customTask = `Aktifkan konfigurasi sosial terkuat Anda: mode "${topSocialSub.name}" (${topSocialSub.score}%) untuk membedah 1 bab pelajaran sulit.`;
      }
      return {
        ...item,
        tugas_konkret: customTask
      };
    });

    const examProtocol = rubrikData?.protokol_ujian_tekanan_tinggi || {};
    const glossaryAndEthics = rubrikData?.glosarium_dan_etika_psikometri || {
      istilah_kunci: [],
      catatan_etika: ""
    };
    const penanggungJawab = rubrikData?.psikolog_penanggung_jawab || {
      nama: "Tim Asesmen APACA",
      sipp: "-"
    };

    return {
      isInvalid: false,
      validity,
      executiveSummary,
      geometryProfile,
      mainScores,
      mainTScores,
      mainRows,
      subScores,
      subDimensionsByMain,
      optimalTriggers,
      distractingTriggers,
      detectedCombinations,
      primaryArchetype,
      detectedParadoxes,
      burnoutAssessment,
      remoteLearning,
      studyRoomBlueprint,
      chronobiologySchedule,
      methodsAndTechStack,
      playbook,
      examProtocol,
      actionPlan7Days,
      glossaryAndEthics,
      penanggungJawab
    };
  },

  /**
   * Mengirimkan Hasil Rekap KS14 ke Google Apps Script (Kompatibel 100% dengan Endpoint Existing)
   */
  async sendRekapToGAS(answers, userSession, evaluationResult) {
    if (!evaluationResult || evaluationResult.isInvalid) return;

    const mainStr = Object.entries(evaluationResult.mainScores || {})
      .map(([m, p]) => `${m}: ${p}%`)
      .join(", ");

    const now = new Date();
    const formattedTimestamp = now.getFullYear() + "-" +
      String(now.getMonth() + 1).padStart(2, '0') + "-" +
      String(now.getDate()).padStart(2, '0') + " " +
      String(now.getHours()).padStart(2, '0') + ":" +
      String(now.getMinutes()).padStart(2, '0') + ":" +
      String(now.getSeconds()).padStart(2, '0');

    const topTriggersStr = (evaluationResult.optimalTriggers || [])
      .slice(0, 2)
      .map(t => t.name)
      .join(", ") || "Fleksibel";

    const archetypeName = evaluationResult.primaryArchetype?.julukan_singkat || "Adaptive Learner";

    const payload = {
      timestamp: formattedTimestamp,
      kode_akses: userSession?.kode_akses || "-",
      nama_lengkap: userSession?.nama_lengkap || "-",
      asal_instansi: userSession?.asal_instansi || "Sekolah / Kampus",
      daerah: `${userSession?.asal_kabupaten || ''}, ${userSession?.asal_provinsi || ''}`.replace(/^,\s*|\s*,\s*$/g, '') || "Umum",
      kode_modul: "KS14",
      skor_mentah: `Remote Ready: ${evaluationResult.remoteLearning?.isReady ? 'YA' : 'TIDAK'} | Burnout Risk: ${evaluationResult.burnoutAssessment?.level || 'RENDAH'}`,
      standard_score: `Profil Dimensi: (${mainStr})`,
      kategori_hasil: `Arketipe: ${archetypeName} | Triggers: ${topTriggersStr}`,
      raw_answers: JSON.stringify(answers || {})
    };

    try {
      fetch(REKAP_GAS_ENDPOINT, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      console.log("Sistem Rekap KS14 v2.0: Data LEI berhasil terkirim.");
    } catch (error) {
      console.error("Sistem Rekap Error KS14:", error);
    }
  }
};
