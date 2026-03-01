import math

from physics.fluid_db import (
    get_fluid,
    ATM_PRESSURE,
    GAMMA_AIR,
)
from physics.gas_model import update_pressure
from physics.reynolds import reynolds_number, regime_blend
from physics.laminar import poiseuille_flow
from physics.turbulent import bernoulli_velocity
from physics.losses import friction_factor, darcy_weisbach_loss


class SimulationEngine:
    def __init__(self, sim):
        self.sim = sim

        # ---- unit conversion ----
        self.P0 = sim.pressure_atm * ATM_PRESSURE
        self.V0 = sim.volume_air_cm3 * 1e-6
        self.h = sim.water_height_cm / 100
        self.d = sim.pipe_diameter_cm / 100
        self.L = sim.pipe_length_cm / 100

        self.r = self.d / 2
        self.A_pipe = math.pi * self.r**2

        self.rho, self.mu = get_fluid(sim)

        bottle_radius = 0.04
        self.A_bottle = math.pi * bottle_radius**2

        self.t = 0.0
        self.V_air = self.V0
        self.P_gas = self.P0

    # ================= BATCH =================
    def run_batch(self):
        data = []
        while self.t <= self.sim.total_time and self.h > 0:
            state = self.step()
            data.append(state)
        return {"data": data}

    # ================= REALTIME ==============
    async def run_realtime(self):
        while self.t <= self.sim.total_time and self.h > 0:
            yield self.step()

    # ================= CORE STEP =============
    def step(self):
        # ---- pressure update ----
        self.P_gas = update_pressure(
            self.P0, self.V0, self.V_air, self.sim.gas_model, GAMMA_AIR
        )

        dP = max(self.P_gas - ATM_PRESSURE, 0)

        # ---- laminar ----
        Q_lam = poiseuille_flow(self.r, self.L, dP, self.mu)
        v_lam = Q_lam / self.A_pipe if self.A_pipe > 0 else 0

        # ---- turbulent ----
        v_turb = bernoulli_velocity(self.P_gas, self.rho)
        Re_est = reynolds_number(self.rho, v_turb, self.d, self.mu)
        f = friction_factor(Re_est)
        hf = darcy_weisbach_loss(f, self.L, self.d, v_turb)

        v_turb_eff = max(v_turb - hf, 0)
        Q_turb = self.A_pipe * v_turb_eff

        # ---- smooth blending ----
        blend = regime_blend(Re_est)
        Q = (1 - blend) * Q_lam + blend * Q_turb
        v = Q / self.A_pipe if self.A_pipe > 0 else 0

        Re = reynolds_number(self.rho, v, self.d, self.mu)

        # ---- update height ----
        dh = (Q * self.sim.dt) / self.A_bottle
        self.h = max(self.h - dh, 0)

        # ---- update air volume ----
        self.V_air = self.V0 + (
            (self.sim.water_height_cm / 100) - self.h
        ) * self.A_bottle

        state = {
            "time": round(self.t, 4),
            "pressure_atm": self.P_gas / ATM_PRESSURE,
            "height_cm": self.h * 100,
            "flow_rate_Ls": Q * 1000,
            "velocity_ms": v,
            "reynolds": Re,
        }

        self.t += self.sim.dt
        return state
