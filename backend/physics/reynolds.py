def reynolds_number(rho, v, d, mu):
    if mu <= 0:
        return 1e9
    return (rho * v * d) / mu


# Smooth blending between laminar and turbulent

def regime_blend(Re):
    if Re <= 2000:
        return 0.0
    if Re >= 4000:
        return 1.0
    return (Re - 2000) / 2000