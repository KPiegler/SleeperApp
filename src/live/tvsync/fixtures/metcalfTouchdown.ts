/**
 * Echte Mitschrift von Sleepers öffentlichem Socket: DEN@PIT, 27.11.2026, Metcalf fängt einen 22-Yard-TD
 * (Q2 1:46). Spielzüge aus `score:nfl:genius` (nur ID, Spiel, Startzeit, Status), Stat-Pushes aus
 * `score:nfl` für Rudolph (4972) und Metcalf (5846). `at` = Eingangszeit, `snapAt` = Start des TD-Spielzugs
 * (gleich ESPNs `wallclock`). Der TD-Stand kam 29,4 s nach dem Snap.
 */
export interface CapturedFrame {
  at: number;
  topic: string;
  event: string;
  payload: Record<string, unknown>;
}

export const METCALF_TOUCHDOWN: { snapAt: number; baseline: Record<string, Record<string, number>>; frames: CapturedFrame[] } = {
  "snapAt": 1795811634000,
  "baseline": {
    "4972": {
      "q1_pass_yd": 5,
      "pts_std": 0.2,
      "pts_ppr": 0.2,
      "pts_half_ppr": 0.2,
      "pass_ypc": 2.5,
      "pass_ypa": 2.5,
      "pass_yd": 5,
      "pass_sack_yds": 12,
      "pass_sack": 1,
      "pass_rush_yd": 5,
      "pass_rtg": 79.2,
      "pass_lng": 5,
      "pass_cmp": 2,
      "pass_att": 2,
      "pass_air_yd": 3,
      "h1_pass_yd": 5,
      "gs": 1,
      "gp": 1,
      "gms_active": 1,
      "cmp_pct": 100
    },
    "5846": {
      "rush_rec_yd": 5,
      "rec_ypt": 5,
      "rec_ypr": 5,
      "rec_yd": 5,
      "rec_tgt": 1,
      "rec_lng": 5,
      "rec_air_yd": 5,
      "rec_5_9": 1,
      "rec": 1,
      "q1_rec_yd": 5,
      "pts_std": 0.5,
      "pts_ppr": 1.5,
      "pts_half_ppr": 1,
      "h1_rec_yd": 5,
      "gp": 1,
      "gms_active": 1,
      "bonus_rec_wr": 1
    }
  },
  "frames": [
    {
      "at": 1795811515065,
      "topic": "score:nfl:genius",
      "event": "updated_play",
      "payload": {
        "play_id": "449:202611228",
        "game_id": "202611228",
        "time": 1795811506000,
        "metadata": {
          "type": "PassCompleted",
          "play_state": "in_progress"
        }
      }
    },
    {
      "at": 1795811519054,
      "topic": "score:nfl:genius",
      "event": "updated_play",
      "payload": {
        "play_id": "449:202611228",
        "game_id": "202611228",
        "time": 1795811506000,
        "metadata": {
          "type": "PassCompleted",
          "play_state": "in_progress"
        }
      }
    },
    {
      "at": 1795811523060,
      "topic": "score:nfl:genius",
      "event": "updated_play",
      "payload": {
        "play_id": "449:202611228",
        "game_id": "202611228",
        "time": 1795811506000,
        "metadata": {
          "type": "PassCompleted",
          "play_state": "in_progress"
        }
      }
    },
    {
      "at": 1795811535090,
      "topic": "score:nfl:genius",
      "event": "updated_play",
      "payload": {
        "play_id": "449:202611228",
        "game_id": "202611228",
        "time": 1795811506000,
        "metadata": {
          "type": "PassCompleted",
          "play_state": "in_progress"
        }
      }
    },
    {
      "at": 1795811539086,
      "topic": "score:nfl:genius",
      "event": "updated_play",
      "payload": {
        "play_id": "449:202611228",
        "game_id": "202611228",
        "time": 1795811506000,
        "metadata": {
          "type": "PassCompleted",
          "play_state": "confirmed"
        }
      }
    },
    {
      "at": 1795811543652,
      "topic": "score:nfl",
      "event": "stat_updated",
      "payload": {
        "player_id": "4972",
        "season": "2026",
        "season_type": "regular",
        "week": 12,
        "game_id": "202611228",
        "category": "stat",
        "stats": {
          "q1_pass_yd": 5,
          "pts_std": 2.08,
          "pts_ppr": 2.08,
          "pts_half_ppr": 2.08,
          "pass_ypc": 17.33,
          "pass_ypa": 17.33,
          "pass_yd": 52,
          "pass_sack_yds": 12,
          "pass_sack": 1,
          "pass_rush_yd": 52,
          "pass_rtg": 118.8,
          "pass_lng": 47,
          "pass_fd": 1,
          "pass_cmp_40p": 1,
          "pass_cmp": 3,
          "pass_att": 3,
          "pass_air_yd": 3,
          "h1_pass_yd": 5,
          "gs": 1,
          "gp": 1,
          "gms_active": 1,
          "cmp_pct": 100,
          "bonus_fd_qb": 1
        }
      }
    },
    {
      "at": 1795811548495,
      "topic": "score:nfl",
      "event": "stat_updated",
      "payload": {
        "player_id": "4972",
        "season": "2026",
        "season_type": "regular",
        "week": 12,
        "game_id": "202611228",
        "category": "stat",
        "stats": {
          "q1_pass_yd": 52,
          "pts_std": 2.08,
          "pts_ppr": 2.08,
          "pts_half_ppr": 2.08,
          "pass_ypc": 17.33,
          "pass_ypa": 17.33,
          "pass_yd": 52,
          "pass_sack_yds": 12,
          "pass_sack": 1,
          "pass_rush_yd": 52,
          "pass_rtg": 118.8,
          "pass_lng": 47,
          "pass_fd": 1,
          "pass_cmp_40p": 1,
          "pass_cmp": 3,
          "pass_att": 3,
          "pass_air_yd": 3,
          "h1_pass_yd": 52,
          "gs": 1,
          "gp": 1,
          "gms_active": 1,
          "cmp_pct": 100,
          "bonus_fd_qb": 1
        }
      }
    },
    {
      "at": 1795811554011,
      "topic": "score:nfl",
      "event": "stat_updated",
      "payload": {
        "player_id": "4972",
        "season": "2026",
        "season_type": "regular",
        "week": 12,
        "game_id": "202611228",
        "category": "stat",
        "stats": {
          "q1_pass_yd": 63,
          "pts_std": 2.52,
          "pts_ppr": 2.52,
          "pts_half_ppr": 2.52,
          "pass_ypc": 21,
          "pass_ypa": 21,
          "pass_yd": 63,
          "pass_sack_yds": 12,
          "pass_sack": 1,
          "pass_rush_yd": 63,
          "pass_rtg": 118.8,
          "pass_lng": 58,
          "pass_fd": 1,
          "pass_cmp_40p": 1,
          "pass_cmp": 3,
          "pass_att": 3,
          "pass_air_yd": 3,
          "h1_pass_yd": 63,
          "gs": 1,
          "gp": 1,
          "gms_active": 1,
          "cmp_pct": 100,
          "bonus_fd_qb": 1
        }
      }
    },
    {
      "at": 1795811557093,
      "topic": "score:nfl:genius",
      "event": "new_play",
      "payload": {
        "play_id": "474:202611228",
        "game_id": "202611228",
        "time": 1795811554000,
        "metadata": {
          "type": "Play",
          "play_state": "in_progress"
        }
      }
    },
    {
      "at": 1795811559086,
      "topic": "score:nfl:genius",
      "event": "updated_play",
      "payload": {
        "play_id": "474:202611228",
        "game_id": "202611228",
        "time": 1795811554000,
        "metadata": {
          "type": "Rush",
          "play_state": "in_progress"
        }
      }
    },
    {
      "at": 1795811561084,
      "topic": "score:nfl:genius",
      "event": "updated_play",
      "payload": {
        "play_id": "474:202611228",
        "game_id": "202611228",
        "time": 1795811554000,
        "metadata": {
          "type": "Rush",
          "play_state": "in_progress"
        }
      }
    },
    {
      "at": 1795811565128,
      "topic": "score:nfl:genius",
      "event": "updated_play",
      "payload": {
        "play_id": "474:202611228",
        "game_id": "202611228",
        "time": 1795811554000,
        "metadata": {
          "type": "Rush",
          "play_state": "in_progress"
        }
      }
    },
    {
      "at": 1795811571086,
      "topic": "score:nfl:genius",
      "event": "updated_play",
      "payload": {
        "play_id": "474:202611228",
        "game_id": "202611228",
        "time": 1795811554000,
        "metadata": {
          "type": "Rush",
          "play_state": "in_progress"
        }
      }
    },
    {
      "at": 1795811573099,
      "topic": "score:nfl:genius",
      "event": "updated_play",
      "payload": {
        "play_id": "474:202611228",
        "game_id": "202611228",
        "time": 1795811554000,
        "metadata": {
          "type": "Rush",
          "play_state": "confirmed"
        }
      }
    },
    {
      "at": 1795811595133,
      "topic": "score:nfl:genius",
      "event": "new_play",
      "payload": {
        "play_id": "489:202611228",
        "game_id": "202611228",
        "time": 1795811592000,
        "metadata": {
          "type": "Play",
          "play_state": "in_progress"
        }
      }
    },
    {
      "at": 1795811597119,
      "topic": "score:nfl:genius",
      "event": "updated_play",
      "payload": {
        "play_id": "489:202611228",
        "game_id": "202611228",
        "time": 1795811592000,
        "metadata": {
          "type": "Rush",
          "play_state": "in_progress"
        }
      }
    },
    {
      "at": 1795811601106,
      "topic": "score:nfl:genius",
      "event": "updated_play",
      "payload": {
        "play_id": "489:202611228",
        "game_id": "202611228",
        "time": 1795811592000,
        "metadata": {
          "type": "Rush",
          "play_state": "in_progress"
        }
      }
    },
    {
      "at": 1795811603109,
      "topic": "score:nfl:genius",
      "event": "updated_play",
      "payload": {
        "play_id": "489:202611228",
        "game_id": "202611228",
        "time": 1795811592000,
        "metadata": {
          "type": "Rush",
          "play_state": "in_progress"
        }
      }
    },
    {
      "at": 1795811611112,
      "topic": "score:nfl:genius",
      "event": "updated_play",
      "payload": {
        "play_id": "363:202611228",
        "game_id": "202611228",
        "time": 1795811096000,
        "metadata": {
          "type": "Kickoff",
          "play_state": "confirmed"
        }
      }
    },
    {
      "at": 1795811611120,
      "topic": "score:nfl:genius",
      "event": "updated_play",
      "payload": {
        "play_id": "402:202611228",
        "game_id": "202611228",
        "time": 1795811349000,
        "metadata": {
          "type": "PassCompleted",
          "play_state": "confirmed"
        }
      }
    },
    {
      "at": 1795811611135,
      "topic": "score:nfl:genius",
      "event": "updated_play",
      "payload": {
        "play_id": "489:202611228",
        "game_id": "202611228",
        "time": 1795811592000,
        "metadata": {
          "type": "Rush",
          "play_state": "in_progress"
        }
      }
    },
    {
      "at": 1795811613120,
      "topic": "score:nfl:genius",
      "event": "updated_play",
      "payload": {
        "play_id": "489:202611228",
        "game_id": "202611228",
        "time": 1795811592000,
        "metadata": {
          "type": "Rush",
          "play_state": "confirmed"
        }
      }
    },
    {
      "at": 1795811635280,
      "topic": "score:nfl:genius",
      "event": "new_play",
      "payload": {
        "play_id": "503:202611228",
        "game_id": "202611228",
        "time": 1795811634000,
        "metadata": {
          "type": "Play",
          "play_state": "in_progress"
        }
      }
    },
    {
      "at": 1795811641151,
      "topic": "score:nfl:genius",
      "event": "updated_play",
      "payload": {
        "play_id": "503:202611228",
        "game_id": "202611228",
        "time": 1795811634000,
        "metadata": {
          "type": "PassCompleted",
          "play_state": "in_progress"
        }
      }
    },
    {
      "at": 1795811643133,
      "topic": "score:nfl:genius",
      "event": "updated_play",
      "payload": {
        "play_id": "503:202611228",
        "game_id": "202611228",
        "time": 1795811634000,
        "metadata": {
          "type": "PassCompleted",
          "play_state": "in_progress"
        }
      }
    },
    {
      "at": 1795811647144,
      "topic": "score:nfl:genius",
      "event": "updated_play",
      "payload": {
        "play_id": "503:202611228",
        "game_id": "202611228",
        "time": 1795811634000,
        "metadata": {
          "type": "PassCompleted",
          "play_state": "in_progress"
        }
      }
    },
    {
      "at": 1795811651147,
      "topic": "score:nfl:genius",
      "event": "updated_play",
      "payload": {
        "play_id": "503:202611228",
        "game_id": "202611228",
        "time": 1795811634000,
        "metadata": {
          "type": "PassCompleted",
          "play_state": "in_progress"
        }
      }
    },
    {
      "at": 1795811653137,
      "topic": "score:nfl:genius",
      "event": "updated_play",
      "payload": {
        "play_id": "503:202611228",
        "game_id": "202611228",
        "time": 1795811634000,
        "metadata": {
          "type": "PassCompleted",
          "play_state": "unconfirmed"
        }
      }
    },
    {
      "at": 1795811658324,
      "topic": "score:nfl",
      "event": "stat_updated",
      "payload": {
        "player_id": "4972",
        "season": "2026",
        "season_type": "regular",
        "week": 12,
        "game_id": "202611228",
        "category": "stat",
        "stats": {
          "q1_pass_yd": 63,
          "pts_std": 2.52,
          "pts_ppr": 2.52,
          "pts_half_ppr": 2.52,
          "pass_ypc": 21,
          "pass_ypa": 21,
          "pass_yd": 63,
          "pass_sack_yds": 12,
          "pass_sack": 1,
          "pass_rush_yd": 63,
          "pass_rtg": 118.8,
          "pass_lng": 58,
          "pass_fd": 1,
          "pass_cmp_40p": 1,
          "pass_cmp": 3,
          "pass_att": 3,
          "pass_air_yd": 8,
          "h1_pass_yd": 63,
          "gs": 1,
          "gp": 1,
          "gms_active": 1,
          "cmp_pct": 100,
          "bonus_fd_qb": 1
        }
      }
    },
    {
      "at": 1795811663395,
      "topic": "score:nfl",
      "event": "stat_updated",
      "payload": {
        "player_id": "4972",
        "season": "2026",
        "season_type": "regular",
        "week": 12,
        "game_id": "202611228",
        "category": "stat",
        "stats": {
          "q1_pass_yd": 63,
          "pts_std": 7.4,
          "pts_ppr": 7.4,
          "pts_half_ppr": 7.4,
          "pass_ypc": 21.25,
          "pass_ypa": 21.25,
          "pass_yd": 85,
          "pass_td_lng": 22,
          "pass_td": 1,
          "pass_sack_yds": 12,
          "pass_sack": 1,
          "pass_rush_yd": 85,
          "pass_rtg": 158.3,
          "pass_lng": 58,
          "pass_fd": 1,
          "pass_cmp_40p": 1,
          "pass_cmp": 4,
          "pass_att": 4,
          "pass_air_yd": 8,
          "h1_pass_yd": 63,
          "gs": 1,
          "gp": 1,
          "gms_active": 1,
          "cmp_pct": 100,
          "bonus_fd_qb": 1
        }
      }
    },
    {
      "at": 1795811663452,
      "topic": "score:nfl",
      "event": "stat_updated",
      "payload": {
        "player_id": "5846",
        "season": "2026",
        "season_type": "regular",
        "week": 12,
        "game_id": "202611228",
        "category": "stat",
        "stats": {
          "rush_rec_yd": 27,
          "rec_ypt": 13.5,
          "rec_ypr": 13.5,
          "rec_yd": 27,
          "rec_yar": 22,
          "rec_tgt": 2,
          "rec_td_lng": 22,
          "rec_td": 1,
          "rec_lng": 22,
          "rec_air_yd": 5,
          "rec_5_9": 1,
          "rec_20_29": 1,
          "rec": 2,
          "q1_rec_yd": 5,
          "pts_std": 8.7,
          "pts_ppr": 10.7,
          "pts_half_ppr": 9.7,
          "h1_rec_yd": 5,
          "gp": 1,
          "gms_active": 1,
          "bonus_rec_wr": 2,
          "anytime_tds": 1
        }
      }
    },
    {
      "at": 1795811668433,
      "topic": "score:nfl",
      "event": "stat_updated",
      "payload": {
        "player_id": "4972",
        "season": "2026",
        "season_type": "regular",
        "week": 12,
        "game_id": "202611228",
        "category": "stat",
        "stats": {
          "q1_pass_yd": 85,
          "pts_std": 7.4,
          "pts_ppr": 7.4,
          "pts_half_ppr": 7.4,
          "pass_ypc": 21.25,
          "pass_ypa": 21.25,
          "pass_yd": 85,
          "pass_td_lng": 22,
          "pass_td": 1,
          "pass_sack_yds": 12,
          "pass_sack": 1,
          "pass_rush_yd": 85,
          "pass_rtg": 158.3,
          "pass_lng": 58,
          "pass_fd": 1,
          "pass_cmp_40p": 1,
          "pass_cmp": 4,
          "pass_att": 4,
          "pass_air_yd": 8,
          "h1_pass_yd": 85,
          "gs": 1,
          "gp": 1,
          "gms_active": 1,
          "cmp_pct": 100,
          "bonus_fd_qb": 1
        }
      }
    },
    {
      "at": 1795811668470,
      "topic": "score:nfl",
      "event": "stat_updated",
      "payload": {
        "player_id": "5846",
        "season": "2026",
        "season_type": "regular",
        "week": 12,
        "game_id": "202611228",
        "category": "stat",
        "stats": {
          "rush_rec_yd": 27,
          "rec_ypt": 13.5,
          "rec_ypr": 13.5,
          "rec_yd": 27,
          "rec_yar": 22,
          "rec_tgt": 2,
          "rec_td_lng": 22,
          "rec_td": 1,
          "rec_lng": 22,
          "rec_air_yd": 5,
          "rec_5_9": 1,
          "rec_20_29": 1,
          "rec": 2,
          "q1_rec_yd": 27,
          "pts_std": 8.7,
          "pts_ppr": 10.7,
          "pts_half_ppr": 9.7,
          "h1_rec_yd": 27,
          "gp": 1,
          "gms_active": 1,
          "bonus_rec_wr": 2,
          "anytime_tds": 1
        }
      }
    },
    {
      "at": 1795811677312,
      "topic": "score:nfl:genius",
      "event": "updated_play",
      "payload": {
        "play_id": "503:202611228",
        "game_id": "202611228",
        "time": 1795811634000,
        "metadata": {
          "type": "PassCompleted",
          "play_state": "confirmed"
        }
      }
    },
    {
      "at": 1795811687175,
      "topic": "score:nfl:genius",
      "event": "new_play",
      "payload": {
        "play_id": "519:202611228",
        "game_id": "202611228",
        "time": 1795811684000,
        "metadata": {
          "type": "ExtraPoint",
          "play_state": "in_progress"
        }
      }
    },
    {
      "at": 1795811691179,
      "topic": "score:nfl:genius",
      "event": "updated_play",
      "payload": {
        "play_id": "519:202611228",
        "game_id": "202611228",
        "time": 1795811684000,
        "metadata": {
          "type": "ExtraPoint",
          "play_state": "in_progress"
        }
      }
    },
    {
      "at": 1795811693173,
      "topic": "score:nfl:genius",
      "event": "updated_play",
      "payload": {
        "play_id": "519:202611228",
        "game_id": "202611228",
        "time": 1795811684000,
        "metadata": {
          "type": "ExtraPoint",
          "play_state": "confirmed"
        }
      }
    },
    {
      "at": 1795811701175,
      "topic": "score:nfl:genius",
      "event": "new_play",
      "payload": {
        "play_id": "ea50c999b57eeea0:202611228",
        "game_id": "202611228",
        "time": 1795811700294,
        "metadata": {
          "type": "Play",
          "play_state": null
        }
      }
    }
  ]
};
