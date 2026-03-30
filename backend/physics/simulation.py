# physics/simulation.py
import math
from physics.constants import ATM_PRESSURE, GAMMA_AIR
from physics.fluid_db import get_fluid
from physics.gas_model import update_pressure
from physics.reynolds import reynolds_number, regime_blend
from physics.laminar import poiseuille_flow
from physics.turbulent import bernoulli_velocity
from physics.losses import friction_factor, darcy_weisbach_loss

class SimulationEngine:
    def __init__(self, sim):
        self.sim = sim

        # unit conversion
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

        self.finished = False
        self.P_MIN = 1e-3

    def run_batch(self):
        data = []
        while self.t <= self.sim.total_time and self.h > 0 and not self.finished:
            state = self.step()
            data.append(state)
        return {"data": data}

    async def run_realtime(self):
        while self.t <= self.sim.total_time and self.h > 0 and not self.finished:
            yield self.step()

    def step(self):
        # Update tekanan gas
        self.P_gas = update_pressure(
            self.P0,
            self.V0,
            self.V_air,
            self.sim.gas_model,
            GAMMA_AIR,
        )

        dP = max(self.P_gas - ATM_PRESSURE, 0)

        if dP <= self.P_MIN:
            self.finished = True
            state = {
                "time": round(self.t, 4),
                "pressure_atm": self.P_gas / ATM_PRESSURE,
                "height_cm": self.h * 100,
                "flow_rate_Ls": 0,
                "velocity_ms": 0,
                "reynolds": 0,
                "status": "pressure_depleted",
            }
            self.t += self.sim.dt
            return state

        # Laminar: Poiseuille
        Q_lam = poiseuille_flow(self.r, self.L, dP, self.mu)
        v_lam = Q_lam / self.A_pipe if self.A_pipe > 0 else 0

        # Turbulen: iterasi 2 langkah untuk mencari kecepatan dengan friction loss
        v_turb_est = bernoulli_velocity(dP, self.rho)  # tebakan awal tanpa loss
        for _ in range(2):
            Re_est = reynolds_number(self.rho, v_turb_est, self.d, self.mu)
            f = friction_factor(Re_est)
            # Dari Darcy-Weisbach: dP = f * (L/D) * (rho * v^2)/2
            # Maka v = sqrt(2*dP/(rho * f * (L/D)))
            if f > 0 and (self.L / self.d) > 0:
                v_turb_est = math.sqrt(2 * dP / (self.rho * f * (self.L / self.d)))
            else:
                v_turb_est = 0
        v_turb = v_turb_est
        Q_turb = self.A_pipe * v_turb

        # Blending regime
        Re_turb = reynolds_number(self.rho, v_turb, self.d, self.mu)
        blend = regime_blend(Re_turb)
        Q = (1 - blend) * Q_lam + blend * Q_turb
        v = Q / self.A_pipe if self.A_pipe > 0 else 0
        Re = reynolds_number(self.rho, v, self.d, self.mu)

        # Update ketinggian air
        dh = (Q * self.sim.dt) / self.A_bottle
        self.h = max(self.h - dh, 0)

        # Update volume udara
        self.V_air = self.V0 + ((self.sim.water_height_cm / 100) - self.h) * self.A_bottle

        state = {
            "time": round(self.t, 4),
            "pressure_atm": self.P_gas / ATM_PRESSURE,
            "height_cm": self.h * 100,
            "flow_rate_Ls": Q * 1000,
            "velocity_ms": v,
            "reynolds": Re,
            "status": "running",
        }

        self.t += self.sim.dt
        return state