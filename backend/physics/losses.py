import math
from physics.fluid_db import G


# Darcy–Weisbach friction factor (Blasius approx for turbulent)

def friction_factor(Re):
    if Re < 2000 and Re > 0:
        return 64 / Re
    if Re <= 0:
        return 0.02
    return 0.3164 / (Re ** 0.25)



def darcy_weisbach_loss(f, L, D, v):
    return f * (L / D) * (v**2 / (2 * G))