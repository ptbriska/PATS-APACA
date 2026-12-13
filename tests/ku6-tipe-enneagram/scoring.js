/* ==========================================================================
   PATS PORTAL - SCORING ENGINE KU6: APACA WPCM (Enneagram Model v2.0)
   Modul Penilaian 36 Block Forced-Choice Pairwise (A vs B)
   Fitur Diagnostik:
   1. Skor Mentah Tipe 1-9 (0-8) + Matriks Duel Head-to-Head (Tie-Breaker)
   2. Main Core Type & Runner-Up Detection
   3. Wing Dynamic, Secondary Wing & Wing Intensity (Strong / Moderate / Dual)
   4. Triad Centers (Gut, Heart, Head skala 0-21) + Ranking Pusat Energi
   5. Tritype (27 Arketipe Kombinasi Gut-Heart-Head)
   6. Blindspot / Shadow Type & Score Differentiation Pattern
   7. Sintesis Eksekutif Psikolog & Integrasi Rekap Google Apps Script
   ========================================================================== */

const REKAP_GAS_ENDPOINT = "https://script.google.com/macros/s/AKfycbxMq4NjUbe0YCiYRrMXG4TvztEi8B7xpc04Te3JNNV7BBnQSCMFD1CgB0lRBUFDINWY/exec";

const KU6_Scoring = {
  /**
   * Evaluasi Komprehensif Jawaban KU6 terhadap rubrik.json v2.0
   * @param {Object} answers - Map jawaban peserta { "1": "A", ..., "36": "B" }
   * @param {Object} soalData - Objek JSON dari soal.json
   * @param {Object} rubrikData - Objek JSON dari rubrik.json v2.0
   * @returns {Object} Hasil diagnostik lengkap untuk dirender di result.html
   */
  evaluate(answers, soalData, rubrikData) {
    if (!soalData || !Array.isArray(soalData.questions)) {
      return { isInvalid: true, message: "Data instrumen soal KU6 tidak ditemukan atau rusak." };
    }

    if (!rubrikData || !rubrikData.tipe_detail) {
      return { isInvalid: true, message: "Data rubrik interpretasi KU6 tidak ditemukan." };
    }

    const typeScores = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0 };
    const headToHead = {
      1: {}, 2: {}, 3: {}, 4: {}, 5: {}, 6: {}, 7: {}, 8: {}, 9: {}
    };

    const questionMap = new Map(soalData.questions.map(q => [Number(q.id), q]));
    let answeredCount = 0;

    // 1. Iterasi 36 Item Pairwise & Catat Matriks Duel Head-to-Head
    for (let i = 1; i <= 36; i++) {
      const qObj = questionMap.get(i);
      const chosenCode = answers ? (answers[i] || answers[String(i)]) : null;

      if (chosenCode && qObj && Array.isArray(qObj.options)) {
        const chosenOpt = qObj.options.find(o => o.code === chosenCode);
        const unchosenOpt = qObj.options.find(o => o.code !== chosenCode);

        if (chosenOpt && chosenOpt.type) {
          const winnerType = Number(chosenOpt.type);
          typeScores[winnerType] = (typeScores[winnerType] || 0) + 1;
          answeredCount++;

          if (unchosenOpt && unchosenOpt.type) {
            const loserType = Number(unchosenOpt.type);
            headToHead[winnerType][loserType] = winnerType;
            headToHead[loserType][winnerType] = winnerType;
          }
        }
      }
    }

    // Validasi Kelengkapan Pengerjaan
    if (answeredCount < 36) {
      return {
        isInvalid: true,
        message: `Pengerjaan belum lengkap (${answeredCount}/36 butir terisi). Silakan lengkapi seluruh pilihan terlebih dahulu.`
      };
    }

    // Helper: Pembanding Dua Tipe dengan Tie-Breaker Duel Langsung
    const triadOfType = {
      1: "Gut", 8: "Gut", 9: "Gut",
      2: "Heart", 3: "Heart", 4: "Heart",
      5: "Head", 6: "Head", 7: "Head"
    };

    const rawTriadTotals = {
      Gut: typeScores[8] + typeScores[9] + typeScores[1],
      Heart: typeScores[2] + typeScores[3] + typeScores[4],
      Head: typeScores[5] + typeScores[6] + typeScores[7]
    };

    const resolveHigherType = (typeA, typeB) => {
      if (typeScores[typeA] !== typeScores[typeB]) {
        return typeScores[typeA] > typeScores[typeB] ? typeA : typeB;
      }
      if (headToHead[typeA] && headToHead[typeA][typeB]) {
        return headToHead[typeA][typeB];
      }
      const triadA = rawTriadTotals[triadOfType[typeA]] || 0;
      const triadB = rawTriadTotals[triadOfType[typeB]] || 0;
      if (triadA !== triadB) {
        return triadA > triadB ? typeA : typeB;
      }
      return typeA < typeB ? typeA : typeB;
    };

    const resolveLowerType = (typeA, typeB) => {
      if (typeScores[typeA] !== typeScores[typeB]) {
        return typeScores[typeA] < typeScores[typeB] ? typeA : typeB;
      }
      if (headToHead[typeA] && headToHead[typeA][typeB]) {
        return headToHead[typeA][typeB] === typeA ? typeB : typeA;
      }
      const triadA = rawTriadTotals[triadOfType[typeA]] || 0;
      const triadB = rawTriadTotals[triadOfType[typeB]] || 0;
      if (triadA !== triadB) {
        return triadA < triadB ? typeA : typeB;
      }
      return typeA > typeB ? typeA : typeB;
    };

    // 2. Urutkan Seluruh 9 Tipe dari Tertinggi ke Terendah
    const sortedTypeIds = [1, 2, 3, 4, 5, 6, 7, 8, 9].sort((a, b) => {
      return resolveHigherType(a, b) === a ? -1 : 1;
    });

    const mainType = sortedTypeIds[0];
    const runnerUpType = sortedTypeIds[1];
    const isCoreTie = typeScores[mainType] === typeScores[runnerUpType];

    // 3. Penentuan Wing Dynamic, Secondary Wing & Intensitas Sayap
    const leftWing = mainType === 1 ? 9 : mainType - 1;
    const rightWing = mainType === 9 ? 1 : mainType + 1;

    const wingType = resolveHigherType(leftWing, rightWing);
    const secondaryWingType = wingType === leftWing ? rightWing : leftWing;

    const scoreDominantWing = typeScores[wingType];
    const scoreSecondaryWing = typeScores[secondaryWingType];
    const wingDiff = Math.abs(scoreDominantWing - scoreSecondaryWing);

    let wingIntensityLabel = "Sayap Seimbang (Dual-Wing Balance)";
    let wingIntensityDesc = `Skor sayap Tipe ${wingType} (${scoreDominantWing}/8) dan Tipe ${secondaryWingType} (${scoreSecondaryWing}/8) terpaut sangat tipis. Anda fleksibel memadukan karakteristik kedua sayap sesuai tuntutan situasi kerja.`;

    if (wingDiff >= 3) {
      wingIntensityLabel = "Sayap Dominan Kuat (Strong Wing Polarity)";
      wingIntensityDesc = `Sayap Tipe ${wingType} (${scoreDominantWing}/8) jauh lebih menonjol dibandingkan Tipe ${secondaryWingType} (${scoreSecondaryWing}/8), sehingga warna gaya kerja sayap ${wingType} terasa sangat konsisten dalam keseharian Anda.`;
    } else if (wingDiff === 2) {
      wingIntensityLabel = "Sayap Moderat (Clear Secondary Flavor)";
      wingIntensityDesc = `Sayap Tipe ${wingType} (${scoreDominantWing}/8) memberikan corak utama yang cukup jelas pada tipe inti Anda, sementara sayap Tipe ${secondaryWingType} (${scoreSecondaryWing}/8) tetap berperan sebagai penyeimbang situasional.`;
    }

    const enneagramCode = `${mainType}w${wingType}`;
    const secondaryEnneagramCode = `${mainType}w${secondaryWingType}`;

    // 4. Penarikan Detail Utama & Sayap dari rubrik.json (dengan Safe Fallback)
    const detailsMap = rubrikData.tipe_detail || {};
    const mainDetail = this._buildSafeTypeDetail(detailsMap[mainType], mainType);
    const runnerUpDetail = this._buildSafeTypeDetail(detailsMap[runnerUpType], runnerUpType);

    const wingDetail = (mainDetail.wings && mainDetail.wings[enneagramCode])
      ? mainDetail.wings[enneagramCode]
      : {
          nama: `${enneagramCode} - Wing Dynamic`,
          deskripsi: "Dinamika ekspresi kepribadian dengan pengaruh sayap bersebelahan.",
          gaya_kerja_spesifik: "Memadukan motivasi inti dengan kecenderungan taktis dari tipe bersebelahan."
        };

    const secondaryWingDetail = (mainDetail.wings && mainDetail.wings[secondaryEnneagramCode])
      ? mainDetail.wings[secondaryEnneagramCode]
      : {
          nama: `${secondaryEnneagramCode} - Secondary Wing`,
          deskripsi: "Pengaruh sayap sekunder yang aktif pada situasi tertentu.",
          gaya_kerja_spesifik: "Berfungsi sebagai cadangan strategi perilaku saat menghadapi variasi tuntutan kerja."
        };

    // Enrich Target Integration & Disintegration dengan Julukan Tipe Tujuan
    const intTargetId = mainDetail.integration.target_tipe;
    const disTargetId = mainDetail.disintegration.target_tipe;
    const intTargetDetail = detailsMap[intTargetId];
    const disTargetDetail = detailsMap[disTargetId];

    const integrationEnriched = {
      ...mainDetail.integration,
      target_label: intTargetDetail
        ? `Tipe ${intTargetId} — ${intTargetDetail.julukan}`
        : `Tipe ${intTargetId}`
    };

    const disintegrationEnriched = {
      ...mainDetail.disintegration,
      target_label: disTargetDetail
        ? `Tipe ${disTargetId} — ${disTargetDetail.julukan}`
        : `Tipe ${disTargetId}`
    };

    // 5. Kalkulasi & Pemeringkatan Triad Centers (Gut, Heart, Head — Skala 0-21)
    const triadOrder = ["Gut", "Heart", "Head"].sort((a, b) => {
      if (rawTriadTotals[a] !== rawTriadTotals[b]) {
        return rawTriadTotals[b] - rawTriadTotals[a];
      }
      // Jika skor Triad seri, utamakan Triad milik Main Core Type
      if (triadOfType[mainType] === a) return -1;
      if (triadOfType[mainType] === b) return 1;
      return 0;
    });

    const primaryTriadKey = triadOrder[0];
    const secondaryTriadKey = triadOrder[1];
    const tertiaryTriadKey = triadOrder[2];

    const triadCatalog = rubrikData.triad_centers || {};
    const buildTriadInfo = (key, rankIndex) => {
      const base = triadCatalog[key] || {};
      const score = rawTriadTotals[key] || 0;
      const maxSkor = base.skor_maksimal || 21;
      return {
        kode: key,
        nama: base.nama || `${key} Center`,
        tipe: base.tipe || [],
        skor: score,
        skor_maksimal: maxSkor,
        persentase: Math.round((score / maxSkor) * 100),
        fokus: base.fokus || "-",
        emosi_dominan: base.emosi_dominan || "-",
        peran_aktif: rankIndex === 0
          ? (base.peran_primer || "-")
          : (base.peran_sekunder || "-"),
        status_pusat: rankIndex === 0
          ? "Pusat Energi Primer"
          : (rankIndex === 1 ? "Pusat Energi Sekunder" : "Pusat Energi Tersier")
      };
    };

    const triadAnalysis = {
      scores: rawTriadTotals,
      ranking: triadOrder,
      primaryKey: primaryTriadKey,
      secondaryKey: secondaryTriadKey,
      tertiaryKey: tertiaryTriadKey,
      details: {
        Gut: buildTriadInfo("Gut", triadOrder.indexOf("Gut")),
        Heart: buildTriadInfo("Heart", triadOrder.indexOf("Heart")),
        Head: buildTriadInfo("Head", triadOrder.indexOf("Head"))
      }
    };

    // 6. Kalkulasi Pola Sebaran Skor (Score Differentiation Pattern)
    const maxScore = typeScores[mainType];
    const minScore = typeScores[sortedTypeIds[8]];
    const scoreSpread = maxScore - minScore;

    const polaCatalog = rubrikData.analisis_pola_skor || {};
    let patternKey = "terdiferensiasi_sehat";
    if (maxScore >= 7 && scoreSpread >= 6) {
      patternKey = "terfokus_tajam";
    } else if (maxScore <= 5 || scoreSpread <= 3) {
      patternKey = "adaptif_merata";
    }

    const patternAnalysis = {
      kode: patternKey,
      skor_tertinggi: maxScore,
      skor_terendah: minScore,
      rentang_sebaran: scoreSpread,
      kategori: (polaCatalog[patternKey] && polaCatalog[patternKey].kategori) || "Profil Terdiferensiasi Seimbang",
      deskripsi: (polaCatalog[patternKey] && polaCatalog[patternKey].deskripsi) || "-"
    };

    // 7. Kalkulasi Tritype (Kombinasi 1 Tipe Tertinggi per Pusat Gut - Heart - Head)
    const topGut = [8, 9, 1].reduce((best, curr) => resolveHigherType(best, curr));
    const topHeart = [2, 3, 4].reduce((best, curr) => resolveHigherType(best, curr));
    const topHead = [5, 6, 7].reduce((best, curr) => resolveHigherType(best, curr));

    // Kunci katalog di rubrik.json selalu berurutan Gut-Heart-Head (contoh: "8-3-5")
    const tritypeCatalogKey = `${topGut}-${topHeart}-${topHead}`;

    // Urutan tampilan dimulai dari Main Core Type diikuti dua pusat lainnya
    const tritypeOrderedNumbers = [topGut, topHeart, topHead].sort((a, b) => {
      if (a === mainType) return -1;
      if (b === mainType) return 1;
      return resolveHigherType(a, b) === a ? -1 : 1;
    });
    const tritypeDisplayCode = tritypeOrderedNumbers.join("-");

    const tritypeCatalog = rubrikData.tritype_catalog || {};
    const tritypeEntry = tritypeCatalog[tritypeCatalogKey] || {
      kode: tritypeCatalogKey,
      julukan: `Tritype ${tritypeDisplayCode}`,
      deskripsi_dinamika: "Kombinasi tiga pusat kecerdasan insting, perasaan, dan pikiran dalam merespons tantangan kerja."
    };

    const gutMemberDetail = this._buildSafeTypeDetail(detailsMap[topGut], topGut);
    const heartMemberDetail = this._buildSafeTypeDetail(detailsMap[topHeart], topHeart);
    const headMemberDetail = this._buildSafeTypeDetail(detailsMap[topHead], topHead);

    const tritypeAnalysis = {
      displayCode: tritypeDisplayCode,
      catalogKey: tritypeCatalogKey,
      julukan: tritypeEntry.julukan,
      deskripsi_dinamika: tritypeEntry.deskripsi_dinamika,
      komponen: {
        Gut: {
          tipe_id: topGut,
          skor: typeScores[topGut],
          julukan: gutMemberDetail.julukan,
          peran: "Cara Bertindak & Menjaga Otonomi"
        },
        Heart: {
          tipe_id: topHeart,
          skor: typeScores[topHeart],
          julukan: heartMemberDetail.julukan,
          peran: "Cara Membangun Citra & Relasi"
        },
        Head: {
          tipe_id: topHead,
          skor: typeScores[topHead],
          julukan: headMemberDetail.julukan,
          peran: "Cara Menganalisis Masalah & Risiko"
        }
      }
    };

    // 8. Kalkulasi Blindspot / Shadow Type (Energi Motivasi Terendah)
    const blindspotCandidates = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(
      t => t !== mainType && t !== wingType
    );
    const blindspotType = blindspotCandidates.reduce((lowest, curr) =>
      resolveLowerType(lowest, curr)
    );
    const blindspotRawDetail = this._buildSafeTypeDetail(detailsMap[blindspotType], blindspotType);

    const blindspotAnalysis = {
      tipe_id: blindspotType,
      skor: typeScores[blindspotType],
      julukan: blindspotRawDetail.julukan,
      triad_label: blindspotRawDetail.triad_label,
      judul_titik_buta: blindspotRawDetail.blindspot_profile.judul_titik_buta,
      dampak_kerja: blindspotRawDetail.blindspot_profile.dampak_kerja,
      potensi_friksi: blindspotRawDetail.blindspot_profile.potensi_friksi,
      saran_kompensasi: blindspotRawDetail.blindspot_profile.saran_kompensasi
    };

    // 9. Susun Array Data Tabel 9 Tipe (Terurut 1-9 untuk Tabulasi Standar)
    const tableRows = [];
    for (let t = 1; t <= 9; t++) {
      const det = this._buildSafeTypeDetail(detailsMap[t], t);
      const score = typeScores[t] || 0;
      const pct = Math.round((score / 8) * 100);
      const rank = sortedTypeIds.indexOf(t) + 1;

      let statusKategori = "Rendah";
      let badgeVariant = "low";

      if (t === mainType) {
        statusKategori = "Main Core Type";
        badgeVariant = "core";
      } else if (t === wingType) {
        statusKategori = "Dominant Wing";
        badgeVariant = "wing";
      } else if (t === blindspotType) {
        statusKategori = "Blindspot / Shadow";
        badgeVariant = "blindspot";
      } else if (score >= 5) {
        statusKategori = "Tinggi";
        badgeVariant = "high";
      } else if (score >= 3) {
        statusKategori = "Sedang";
        badgeVariant = "medium";
      }

      tableRows.push({
        tipe_id: t,
        julukan: det.julukan,
        triad: det.triad,
        skor: score,
        persentase: pct,
        rank: rank,
        status_kategori: statusKategori,
        badge_variant: badgeVariant
      });
    }

    // 10. Sintesis Eksekutif Psikolog Personal (2 Paragraf Dinamis)
    const primaryTriadObj = triadAnalysis.details[primaryTriadKey];
    const secondaryTriadObj = triadAnalysis.details[secondaryTriadKey];

    const tieClause = isCoreTie
      ? ` Meskipun skor mentah Anda berimbang dengan Tipe ${runnerUpType} (${runnerUpDetail.julukan}), hasil analisis perbandingan langsung (head-to-head) menempatkan Tipe ${mainType} sebagai jangkar motivasi utama Anda.`
      : "";

    const executiveSummary = [
      `Secara keseluruhan, profil motivasi kerja Anda berpusat pada arketipe ${enneagramCode} (${mainDetail.julukan}) dengan karakteristik ${wingIntensityLabel.toLowerCase()}.${tieClause} Energi psikologis Anda paling kuat berpusat pada ${primaryTriadObj.nama} (${primaryTriadObj.skor}/21 poin) dan didukung oleh ${secondaryTriadObj.nama} (${secondaryTriadObj.skor}/21 poin), yang menunjukkan bahwa Anda memproses keputusan kerja terutama melalui dorongan ${primaryTriadKey === "Gut" ? "insting tindakan dan otonomi" : primaryTriadKey === "Heart" ? "koneksi interpersonal dan pencapaian citra" : "analisis logis dan antisipasi risiko"}.`,
      `Dalam menghadapi tantangan profesional sehari-hari, Anda mengoperasikan pola Tritype ${tritypeDisplayCode} (${tritypeAnalysis.julukan})—memadukan ketegasan Tipe ${topGut}, kepekaan nilai Tipe ${topHeart}, dan strategi berpikir Tipe ${topHead}. Di sisi lain, skor terendah pada Tipe ${blindspotType} (${blindspotAnalysis.judul_titik_buta}) menjadi area titik buta alami yang perlu diimbangi melalui kolaborasi tim agar keputusan Anda tetap komprehensif.`
    ];

    // 11. Informasi Metadata Laporan & Pengesahan
    const psikologInfo = rubrikData.psikolog_penanggung_jawab || {
      nama: "Tim Asesmen APACA",
      sipp: "-"
    };

    const panduanInterpretasi = rubrikData.panduan_interpretasi || {
      metodologi_skoring: "Instrumen KU6 menggunakan desain Ipsative Forced-Choice Pairwise 36 blok.",
      catatan_penggunaan: "Profil ini memetakan motivasi kerja dan arah pengembangan profesional.",
      validitas_profil: "Evaluasi mencakup Core Type, Wing, Tritype, Blindspot, dan Integration/Disintegration."
    };

    return {
      isInvalid: false,
      kodeTes: rubrikData.kode_tes || "KU6",
      namaTes: rubrikData.nama_tes || "APACA Work Personality & Core Motivation Inventory (WPCM - Enneagram Model)",
      informasiUmum: rubrikData.informasi_umum || "",
      psikologPenanggungJawab: psikologInfo,
      panduanInterpretasi: panduanInterpretasi,

      // Identitas Tipe & Sayap
      mainType: mainType,
      runnerUpType: runnerUpType,
      isCoreTie: isCoreTie,
      wingType: wingType,
      secondaryWingType: secondaryWingType,
      enneagramCode: enneagramCode,
      secondaryEnneagramCode: secondaryEnneagramCode,
      wingIntensity: {
        label: wingIntensityLabel,
        deskripsi: wingIntensityDesc,
        selisih: wingDiff,
        skor_sayap_dominan: scoreDominantWing,
        skor_sayap_sekunder: scoreSecondaryWing
      },

      // Skor & Visualisasi
      rawScores: typeScores,
      sortedTypeIds: sortedTypeIds,
      tableRows: tableRows,
      patternAnalysis: patternAnalysis,

      // Pusat Energi, Tritype & Blindspot
      triadScores: rawTriadTotals,
      triadAnalysis: triadAnalysis,
      tritypeAnalysis: tritypeAnalysis,
      blindspotAnalysis: blindspotAnalysis,

      // Konten Diagnostik Lengkap
      executiveSummary: executiveSummary,
      mainDetail: mainDetail,
      runnerUpDetail: runnerUpDetail,
      wingDetail: wingDetail,
      secondaryWingDetail: secondaryWingDetail,
      integrationEnriched: integrationEnriched,
      disintegrationEnriched: disintegrationEnriched
    };
  },

  /**
   * Membangun objek tipe_detail yang terjamin lengkap tanpa properti undefined
   */
  _buildSafeTypeDetail(rawDetail, typeId) {
    const d = rawDetail || {};
    return {
      tipe_id: d.tipe_id || typeId,
      julukan: d.julukan || `Core Type ${typeId}`,
      triad: d.triad || "Gut",
      triad_label: d.triad_label || "Instinctive Center",
      ringkasan_perilaku: Array.isArray(d.ringkasan_perilaku)
        ? d.ringkasan_perilaku
        : [d.ringkasan_perilaku || "-"],
      core_desire: {
        inti: (d.core_desire && d.core_desire.inti) || "-",
        manifestasi_kerja: (d.core_desire && d.core_desire.manifestasi_kerja) || "-"
      },
      core_fear: {
        inti: (d.core_fear && d.core_fear.inti) || "-",
        manifestasi_kerja: (d.core_fear && d.core_fear.manifestasi_kerja) || "-"
      },
      wings: d.wings || {},
      perbandingan_sayap: d.perbandingan_sayap || "-",
      blindspot_profile: {
        judul_titik_buta: (d.blindspot_profile && d.blindspot_profile.judul_titik_buta) || "-",
        dampak_kerja: (d.blindspot_profile && d.blindspot_profile.dampak_kerja) || "-",
        potensi_friksi: (d.blindspot_profile && d.blindspot_profile.potensi_friksi) || "-",
        saran_kompensasi: (d.blindspot_profile && d.blindspot_profile.saran_kompensasi) || "-"
      },
      kekuatan_utama: Array.isArray(d.kekuatan_utama) ? d.kekuatan_utama : [],
      kelemahan_utama: Array.isArray(d.kelemahan_utama) ? d.kelemahan_utama : [],
      gaya_komunikasi: {
        karakteristik: (d.gaya_komunikasi && d.gaya_komunikasi.karakteristik) || "-",
        cara_menerima_kritik: (d.gaya_komunikasi && d.gaya_komunikasi.cara_menerima_kritik) || "-",
        kata_kunci_efektif: (d.gaya_komunikasi && d.gaya_komunikasi.kata_kunci_efektif) || "-"
      },
      gaya_kepemimpinan: {
        gaya_utama: (d.gaya_kepemimpinan && d.gaya_kepemimpinan.gaya_utama) || "-",
        cara_memotivasi_tim: (d.gaya_kepemimpinan && d.gaya_kepemimpinan.cara_memotivasi_tim) || "-",
        tantangan_delegasi: (d.gaya_kepemimpinan && d.gaya_kepemimpinan.tantangan_delegasi) || "-"
      },
      pengambilan_keputusan_dan_konflik: {
        pola_keputusan: (d.pengambilan_keputusan_dan_konflik && d.pengambilan_keputusan_dan_konflik.pola_keputusan) || "-",
        respons_konflik: (d.pengambilan_keputusan_dan_konflik && d.pengambilan_keputusan_dan_konflik.respons_konflik) || "-"
      },
      lingkungan_kerja: {
        ideal: (d.lingkungan_kerja && d.lingkungan_kerja.ideal) || "-",
        red_flag: (d.lingkungan_kerja && d.lingkungan_kerja.red_flag) || "-"
      },
      user_manual: {
        dos: (d.user_manual && Array.isArray(d.user_manual.dos)) ? d.user_manual.dos : [],
        donts: (d.user_manual && Array.isArray(d.user_manual.donts)) ? d.user_manual.donts : [],
        partner_sinergi: (d.user_manual && d.user_manual.partner_sinergi) || "-",
        tipe_rawan_friksi: (d.user_manual && d.user_manual.tipe_rawan_friksi) || "-"
      },
      pemicu_stres: Array.isArray(d.pemicu_stres) ? d.pemicu_stres : [],
      disintegration: {
        target_tipe: (d.disintegration && d.disintegration.target_tipe) || 0,
        judul: (d.disintegration && d.disintegration.judul) || "-",
        sinyal_peringatan_dini: (d.disintegration && Array.isArray(d.disintegration.sinyal_peringatan_dini))
          ? d.disintegration.sinyal_peringatan_dini
          : [],
        deskripsi_perilaku: (d.disintegration && d.disintegration.deskripsi_perilaku) || "-",
        protokol_pemulihan_cepat: (d.disintegration && d.disintegration.protokol_pemulihan_cepat) || "-"
      },
      integration: {
        target_tipe: (d.integration && d.integration.target_tipe) || 0,
        judul: (d.integration && d.integration.judul) || "-",
        deskripsi_perilaku: (d.integration && d.integration.deskripsi_perilaku) || "-",
        indikator_kematangan: (d.integration && Array.isArray(d.integration.indikator_kematangan))
          ? d.integration.indikator_kematangan
          : []
      },
      karir_dan_peran: {
        peran_alami_tim: (d.karir_dan_peran && d.karir_dan_peran.peran_alami_tim) || "-",
        alasan_psikologis: (d.karir_dan_peran && d.karir_dan_peran.alasan_psikologis) || "-",
        rekomendasi_jabatan: (d.karir_dan_peran && Array.isArray(d.karir_dan_peran.rekomendasi_jabatan))
          ? d.karir_dan_peran.rekomendasi_jabatan
          : []
      },
      roadmap_pengembangan: {
        mindset_shift: (d.roadmap_pengembangan && d.roadmap_pengembangan.mindset_shift) || "-",
        daily_micro_habit: (d.roadmap_pengembangan && d.roadmap_pengembangan.daily_micro_habit) || "-",
        behavioral_challenge_30_hari: (d.roadmap_pengembangan && d.roadmap_pengembangan.behavioral_challenge_30_hari) || "-",
        pertanyaan_refleksi: (d.roadmap_pengembangan && Array.isArray(d.roadmap_pengembangan.pertanyaan_refleksi))
          ? d.roadmap_pengembangan.pertanyaan_refleksi
          : []
      }
    };
  },

  /**
   * Mengirimkan Hasil Rekap KU6 ke Google Apps Script (GAS)
   */
  async sendRekapToGAS(answers, userSession, evaluationResult) {
    if (!evaluationResult || evaluationResult.isInvalid) return;

    const scores = evaluationResult.rawScores;
    const rawStr = Object.entries(scores).map(([t, val]) => `T${t}:${val}`).join(", ");
    const triadStr = `Gut:${evaluationResult.triadScores.Gut}/21, Heart:${evaluationResult.triadScores.Heart}/21, Head:${evaluationResult.triadScores.Head}/21`;
    const tritypeCode = evaluationResult.tritypeAnalysis ? evaluationResult.tritypeAnalysis.displayCode : "-";
    const blindspotId = evaluationResult.blindspotAnalysis ? evaluationResult.blindspotAnalysis.tipe_id : "-";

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
      asal_instansi: userSession.asal_instansi || "Umum",
      daerah: `${userSession.asal_kabupaten || ''}, ${userSession.asal_provinsi || ''}`.replace(/^,\s*|\s*,\s*$/g, '') || "Umum",
      kode_modul: "KU6",
      skor_mentah: `Enneagram: ${evaluationResult.enneagramCode} | Tritype: ${tritypeCode} | Blindspot: T${blindspotId}`,
      standard_score: `${rawStr} | ${triadStr}`,
      kategori_hasil: `Profil: ${evaluationResult.mainDetail.julukan} (${evaluationResult.tritypeAnalysis.julukan})`,
      raw_answers: JSON.stringify(answers)
    };

    try {
      fetch(REKAP_GAS_ENDPOINT, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      console.log("Sistem Rekap KU6 v2.0: Data Enneagram & Tritype berhasil terkirim.");
    } catch (error) {
      console.error("Sistem Rekap Error KU6:", error);
    }
  }
};
