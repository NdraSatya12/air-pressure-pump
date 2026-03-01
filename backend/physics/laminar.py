import math


def poiseuille_flow(r, L, dP, mu):
    if dP <= 0 or mu <= 0:
        return 0.0
    return (math.pi * r**4 * dP) / (8 * mu * L)