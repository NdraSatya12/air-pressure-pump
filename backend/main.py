from fastapi import FastAPI, WebSocket
from fastapi.middleware.cors import CORSMiddleware
import asyncio

from physics.simulation import SimulationEngine
from models.schemas import SimulationInput

app = FastAPI(title="Air Pressure Water Pump — Realistic Engine")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.post("/simulate_once")
def simulate_once(sim: SimulationInput):
    engine = SimulationEngine(sim)
    return engine.run_batch()

import math

RHO_WATER = 1000
G = 9.81
P_ATM = 101325


def compute_pressure(P0, V0, V_air):
    # Isotermal: P0 V0 = P V
    return P0 * V0 / V_air


def compute_height(h, Q, A_tank, dt):
    return max(h - (Q / A_tank) * dt, 0)


def compute_flow(Cd, A_pipe, pressure_inside, h):
    deltaP = pressure_inside - P_ATM + RHO_WATER * G * h
    if deltaP <= 0:
        return 0.0
    v = math.sqrt(2 * deltaP / RHO_WATER)
    return Cd * A_pipe * v

@app.websocket("/ws/simulate")
async def websocket_sim(websocket: WebSocket):
    await websocket.accept()

    # ===== PARAMETER BOTOL =====
    P0 = 1.2 * P_ATM          # tekanan awal (Pa)
    V_bottle = 0.0006         # volume botol total (m³) ~600 ml
    V_air0 = 0.0002           # volume udara awal
    h = 0.15                  # tinggi air awal (m)

    d_pipe = 0.006            # diameter pipa (m)
    Cd = 0.62                 # discharge coefficient
    A_pipe = math.pi * (d_pipe/2)**2
    A_tank = 0.008            # luas penampang botol (m²)

    # ===== WAKTU =====
    t = 0.0
    dt = 0.02

    # ===== STATE DINAMIS =====
    V_air = V_air0

    while True:

        # --- tekanan udara (isotermal)
        pressure = compute_pressure(P0, V_air0, V_air)

        # --- debit keluar
        flow = compute_flow(Cd, A_pipe, pressure, h)

        # --- update tinggi air
        h = compute_height(h, flow, A_tank, dt)

        # --- update volume udara (air keluar → udara membesar)
        V_air = V_bottle - (h * A_tank)

        # kirim ke frontend
        await websocket.send_json({
            "t": t,
            "pressure": pressure,
            "height": h,
            "flow": flow
        })

        t += dt
        await asyncio.sleep(dt)