# physics/turbulent.py
import math
from physics.constants import ATM_PRESSURE

def bernoulli_velocity(Pgas, rho):
    dP = max(Pgas - ATM_PRESSURE, 0)
    if dP <= 0:
        return 0.0
    return math.sqrt(2 * dP / rho)