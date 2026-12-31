// Grounded, purposeful Bot AI for Aero Atrium 3D (world units: deck x in [-7.8, +7.8], y=0)
export function updateBotAI(bot, opponent, bay, worldGeom, dt, time) {
  const input = {
    left: false, right: false, up: false, down: false,
    jump: false, jumpPressed: false,
    attack: false, attackPressed: false,
    special: false, specialPressed: false,
    shield: false, interact: false,
  };

  if (!bot.ai) {
    bot.ai = {
      attackCd: 0.35,
      specialCd: 1.6,
      jumpCd: 2.0,
      shieldTimer: 0,
      shieldCd: 0,
      decisionTimer: 0.2,
      stance: 'approach', // 'approach' | 'space' | 'retreat'
      desiredDist: 2.1,
      reactTimer: 0,
      airborneOppTime: 0,
    };
  }
  const ai = bot.ai;
  ai.attackCd = Math.max(0, ai.attackCd - dt);
  ai.specialCd = Math.max(0, ai.specialCd - dt);
  ai.jumpCd = Math.max(0, ai.jumpCd - dt);
  ai.shieldTimer = Math.max(0, ai.shieldTimer - dt);
  ai.shieldCd = Math.max(0, ai.shieldCd - dt);
  ai.decisionTimer = Math.max(0, ai.decisionTimer - dt);
  ai.reactTimer = Math.max(0, ai.reactTimer - dt);

  const stage = worldGeom.stage || worldGeom.mainDeck;
  const minX = (stage.left ?? stage.x) + 0.65;
  const maxX = (stage.right ?? (stage.x + stage.w)) - 0.65;
  const ladders = worldGeom.ladders;

  const moveToward = (tx, tol = 0.28) => {
    if (bot.x < tx - tol) input.right = true;
    else if (bot.x > tx + tol) input.left = true;
  };

  if (bot.mode === 'mech') {
    // 1. Off-stage recovery ONLY
    if (bot.x < minX || bot.x > maxX || bot.y < -1.45) {
      const recoverX = bot.x < -8.8 ? -11.0 : bot.x > 11.2 ? 12.2 : 0;
      moveToward(recoverX, 0.6);
      const wantJump = bot.jumpsLeft > 0 && (
        (bot.jumpsLeft >= 2 && bot.vy <= 1.5) ||
        (bot.jumpsLeft === 1 && bot.vy < 0.4 && bot.y < 0.2)
      );
      if (wantJump) {
        input.jump = true;
        input.jumpPressed = true;
        ai.jumpCd = 0.32;
      }
      return input;
    }

    const dx = opponent.x - bot.x;
    const dy = opponent.y - bot.y;
    const adx = Math.abs(dx);

    // Track if opponent has been high on a platform/airborne for >0.6s
    if (dy > 2.2) ai.airborneOppTime += dt;
    else ai.airborneOppTime = 0;

    // 2. Hunting an ejected pilot on front layer — stay grounded and use Ground Sweep!
    if (opponent.mode === 'pilot' && opponent.layer === 'front') {
      moveToward(opponent.x, 0.5);
      if (adx < 2.25 && Math.abs(dy) < 1.35 && ai.attackCd <= 0) {
        if (dx > 0) input.right = true; else input.left = true;
        input.down = true;
        input.attack = true;
        input.attackPressed = true;
        ai.attackCd = 0.72 + Math.random() * 0.22;
      } else if (dy > 2.2 && opponent.grounded && bot.grounded && ai.jumpCd <= 0) {
        input.jump = true;
        input.jumpPressed = true;
        ai.jumpCd = 3.2;
      }
      return input;
    }

    // 3. Opponent pilot is on the gantry — patrol grounded and fire missiles
    if (opponent.mode === 'pilot' && opponent.layer === 'gantry') {
      const patrolX = Math.sin(time * 0.9) * 3.6;
      moveToward(patrolX, 0.5);
      if (ai.specialCd <= 0 && Math.abs(bot.x - opponent.x) < 7.2) {
        if (dx > 0) input.right = true; else input.left = true;
        input.special = true;
        input.specialPressed = true;
        ai.specialCd = 2.4 + Math.random() * 0.8;
      }
      return input;
    }

    // 4. Active shield hold
    if (ai.shieldTimer > 0) {
      input.shield = true;
      return input;
    }

    // 5. Reaction-delayed shield against nearby incoming attack
    if (
      adx < 2.9 &&
      Math.abs(dy) < 1.8 &&
      opponent.attackTimer > 0 &&
      bot.grounded &&
      ai.shieldCd <= 0 &&
      ai.reactTimer <= 0
    ) {
      ai.reactTimer = 0.22;
      if (Math.random() < 0.36) {
        ai.shieldTimer = 0.26 + Math.random() * 0.14;
        ai.shieldCd = 1.6 + Math.random() * 0.8;
        input.shield = true;
        return input;
      }
    }

    // 6. Periodic tactical stance decision (grounded footsies & spacing!)
    if (ai.decisionTimer <= 0) {
      ai.decisionTimer = 0.32 + Math.random() * 0.36;
      const r = Math.random();
      if (adx > 4.2) {
        ai.stance = 'approach';
        ai.desiredDist = 1.85 + Math.random() * 0.65;
      } else if (r < 0.55) {
        ai.stance = 'approach';
        ai.desiredDist = 1.65 + Math.random() * 0.55;
      } else if (r < 0.82) {
        ai.stance = 'space';
        ai.desiredDist = 2.4 + Math.random() * 0.7;
      } else {
        ai.stance = 'retreat';
        ai.desiredDist = 3.8;
      }
    }

    // Execute grounded movement & spacing
    if (ai.stance === 'retreat' && adx < 3.4) {
      const awayX = Math.max(minX + 0.8, Math.min(maxX - 0.8, bot.x - Math.sign(dx || 1) * 2.5));
      moveToward(awayX, 0.3);
    } else if (adx > ai.desiredDist + 0.25) {
      moveToward(opponent.x, ai.desiredDist);
    } else if (ai.stance === 'space' && adx < ai.desiredDist - 0.35) {
      const backX = Math.max(minX + 0.8, Math.min(maxX - 0.8, bot.x - Math.sign(dx || 1) * 1.4));
      moveToward(backX, 0.25);
    }

    // Drop down from a platform if opponent is below us on Deck 07
    if (bot.grounded && bot.y > 0.5 && dy < -1.2 && Math.random() < 0.12) {
      input.down = true;
    }

    // Jump ONLY with clear purpose (opponent perched on high platform >0.65s) — strict cooldown!
    if (ai.airborneOppTime > 0.65 && bot.grounded && ai.jumpCd <= 0 && bot.jumpsLeft > 0) {
      input.jump = true;
      input.jumpPressed = true;
      ai.jumpCd = 5.5 + Math.random() * 2.5;
      ai.airborneOppTime = 0;
    }

    // Airborne attacks (Flying Side Kick when chasing forward, Diving Punch when neutral!)
    if (!bot.grounded && adx < 3.4 && Math.abs(dy) < 2.4 && ai.attackCd <= 0) {
      if (adx > 1.4) {
        if (dx > 0) input.right = true; else input.left = true;
      }
      input.attack = true;
      input.attackPressed = true;
      ai.attackCd = 0.55;
      return input;
    }

    // Grounded melee attacks (3-hit jab combo, W+J uppercut, dash haymaker smash!)
    if (adx < 2.55 && Math.abs(dy) < 2.1 && ai.attackCd <= 0) {
      input.attack = true;
      input.attackPressed = true;
      if ((dy > 1.0 && dy < 2.6) || (opponent.percent > 55 && Math.random() < 0.34)) {
        input.up = true;
        ai.attackCd = 0.58 + Math.random() * 0.25;
      } else if (opponent.percent > 45 && Math.random() < 0.32) {
        if (dx > 0) input.right = true; else input.left = true;
        ai.attackCd = 0.62 + Math.random() * 0.28;
      } else {
        ai.attackCd = 0.26 + Math.random() * 0.22;
      }
    } else if (adx > 4.0 && adx < 9.8 && Math.abs(dy) < 2.8 && ai.specialCd <= 0) {
      if (dx > 0) input.right = true; else input.left = true;
      input.special = true;
      input.specialPressed = true;
      ai.specialCd = 2.4 + Math.random() * 1.2;
    }
    return input;
  }

  // --- PILOT MODE (grounded, purposeful ladder climb — ZERO bunny-hopping!) ---
  const bayReady = bay.state === 'ready' || bay.refillProgress > 0.72;

  if (bot.inPod) {
    moveToward(worldGeom.bay.x, 0.4);
    return input;
  }

  if (bot.layer === 'front') {
    // Pick the safer/closer ladder (avoid running right into enemy mech if possible)
    let targetLadder = ladders[0];
    let bestScore = Infinity;
    for (const l of ladders) {
      const dist = Math.abs(l.x - bot.x);
      const danger = opponent.mode === 'mech' && Math.abs(opponent.x - l.x) < 2.2 ? 4.5 : 0;
      if (dist + danger < bestScore) {
        bestScore = dist + danger;
        targetLadder = l;
      }
    }
    moveToward(targetLadder.x, 0.18);
    if (Math.abs(bot.x - targetLadder.x) < 0.6) {
      input.up = true; // climb purposefully to gantry!
    }
  } else {
    // On gantry: race to spare bay, poke enemy pilot if blocking, hold E to wake
    if (bayReady) {
      if (
        opponent.mode === 'pilot' &&
        opponent.layer === 'gantry' &&
        Math.abs(opponent.x - bot.x) < 1.0 &&
        ai.attackCd <= 0
      ) {
        if (opponent.x > bot.x) input.right = true; else input.left = true;
        input.attack = true;
        input.attackPressed = true;
        ai.attackCd = 0.5;
        return input;
      }
      moveToward(worldGeom.bay.x, 0.32);
      if (Math.abs(bot.x - worldGeom.bay.x) < worldGeom.bay.r && bay.state === 'ready') {
        input.interact = true;
      }
    } else {
      // Wait calmly near bay without jumping
      const waitX = Math.sin(time * 0.8) * 1.4;
      moveToward(waitX, 0.35);
    }
  }
  return input;
}
