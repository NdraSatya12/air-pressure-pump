FLUIDS = {
    "water": {"rho": 1000.0, "mu": 0.001},
    "oil": {"rho": 900.0, "mu": 0.1},
    "honey": {"rho": 1420.0, "mu": 10.0},
}

ATM_PRESSURE = 101325.0
GAMMA_AIR = 1.4
G = 9.81


def get_fluid(sim):
    if sim.fluid == "custom":
        return sim.custom_rho or 1000.0, sim.custom_mu or 0.001
    props = FLUIDS.get(sim.fluid, FLUIDS["water"])
    return props["rho"], props["mu"]