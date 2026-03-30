# main.py
from fastapi import FastAPI, WebSocket
from fastapi.middleware.cors import CORSMiddleware
import asyncio
import math

from models.schemas import SimulationInput
from physics.simulation import SimulationEngine
from physics.constants import ATM_PRESSURE

app = FastAPI(title="Air Pressure Water Pump — Realistic Engine")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.post("/simulate_once")
def simulate_once(sim: SimulationInput):
    print(f"Received simulation request: {sim}")
    engine = SimulationEngine(sim)
    result = engine.run_batch()
    print(f"Returning {len(result['data'])} data points")
    return result

@app.websocket("/ws/simulate")
async def websocket_sim(websocket: WebSocket):
    await websocket.accept()

    P0 = 1.2 * ATM_PRESSURE
    V_bottle = 0.0006       # m³
    V_air0 = 0.0002         # m³
    h = 0.15                # m
    d_pipe = 0.006          # m
    Cd = 0.62
    A_pipe = math.pi * (d_pipe/2)**2
    A_tank = 0.008          # m²
    t = 0.0
    dt = 0.02
    V_air = V_air0

    while True:
        pressure = P0 * V_air0 / V_air   # isotermal
        deltaP = max(pressure - ATM_PRESSURE, 0)
        flow = Cd * A_pipe * math.sqrt(2 * deltaP / 1000)  # asumsi densitas air 1000 kg/m³
        h = max(h - (flow / A_tank) * dt, 0)
        V_air = V_bottle - (h * A_tank)
        await websocket.send_json({
            "t": t,
            "pressure": pressure,
            "height": h,
            "flow": flow
        })
        t += dt
        await asyncio.sleep(dt)