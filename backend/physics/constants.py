# physics/constants.py
ATM_PRESSURE = 101325.0   # Pa
GAMMA_AIR = 1.4
G = 9.81                  # m/s²

FLUIDS = {
    "water": {"rho": 1000.0, "mu": 0.001},
    "oil":   {"rho": 900.0,  "mu": 0.1},
    "honey": {"rho": 1420.0, "mu": 10.0},
}