# ADR 0002: Modern Python Toolchain (uv, ruff, mypy, hatch)

## Status
Accepted

## Context
Current project uses `pip`, `requirements.txt`, no linting, no type checking, and `setuptools` for packaging. Need a modern, fast, reproducible toolchain that enforces quality gates.

## Decision
Adopt **uv** as the single tool for:
- Virtual environment management (`uv venv`, `uv sync`)
- Dependency resolution (`uv add`, `uv remove`, `uv lock`)
- Package building (`uv build` via hatchling backend)
- Running tools (`uv run pytest`, `uv run ruff`, `uv run mypy`)

**Quality Tools:**
- **ruff** — Linting + formatting (replaces flake8, black, isort, pyupgrade)
- **mypy --strict** — Static type checking
- **hypothesis** — Property-based testing
- **pytest** — Test runner with coverage

**Project Config (`pyproject.toml`):**
```toml
[build-system]
requires = ["hatchling"]
build-backend = "hatchling.build"

[project]
name = "rixlab-risk"
version = "2.0.0"
requires-python = ">=3.11"
dependencies = [
    "numpy>=2.0",
    "pandas>=2.2",
    "scipy>=1.13",
    "arch>=6.2",
    "statsmodels>=0.14",
    "pydantic>=2.7",
    "pydantic-settings>=2.3",
    "duckdb>=1.0",
    "alembic>=1.13",
    "great-expectations>=0.18",
    "mlflow>=2.15",
    "structlog>=24.1",
    "opentelemetry-api>=1.25",
    "opentelemetry-sdk>=1.25",
]

[project.optional-dependencies]
dev = [
    "pytest>=8.2",
    "pytest-cov>=5.0",
    "hypothesis>=6.100",
    "pytest-benchmark>=4.0",
    "ruff>=0.5",
    "mypy>=1.10",
    "pre-commit>=3.7",
    "import-linter>=2.2",
]
docs = ["mkdocs-material", "mkdocstrings[python]"]

[tool.uv.sources]
rixlab-risk = { path = ".", editable = true }

[tool.ruff]
line-length = 100
target-version = "py311"
lint.select = ["E", "F", "I", "N", "W", "UP", "B", "C4", "PTH", "T20", "PER", "RUF", "SIM", "TID", "ARG", "FLY", "NPY", "PD", "PYI", "TCH", "TRY", "ERA", "LOG", "PIE", "PT", "Q", "RET", "SLF", "SLOT", "TRV", "U", "YTT"]
format.quote-style = "single"
format.indent-style = "space"

[tool.mypy]
python_version = "3.11"
strict = true
warn_return_any = true
warn_unused_ignores = true
disallow_untyped_defs = true
no_implicit_optional = true

[tool.pytest.ini_options]
addopts = "-ra -q --strict-markers --strict-config"
testpaths = ["tests"]
pythonpath = ["src"]

[tool.coverage.run]
source = ["src/rixlab_risk"]
branch = true

[tool.importlinter]
root_package = "rixlab_risk"
contracts = [
    { name = "DomainForbiddenImports", type = "forbidden", source = "rixlab_risk.domain", forbidden = ["rixlab_risk.infrastructure", "rixlab_risk.interfaces"] },
    { name = "ApplicationForbiddenImports", type = "forbidden", source = "rixlab_risk.application", forbidden = ["rixlab_risk.interfaces"] },
]
```

## Consequences
### Positive
- Single tool (`uv`) replaces pip, pip-tools, virtualenv, poetry, hatch
- 10-100x faster dependency resolution and installs
- Reproducible builds via `uv.lock` (committed to git)
- Ruff catches 90%+ of issues in milliseconds
- Mypy strict prevents entire classes of runtime bugs
- Import-linter enforces Clean Architecture boundaries automatically

### Negative
- Team learning curve for uv/ruff/mypy strict
- Some legacy patterns (e.g., `setup.py`, `requirements.txt`) must be removed
- Hypothesis property tests require thinking in properties, not examples

## Migration Path
1. Add `pyproject.toml` with new config
2. Run `uv sync --all-extras` → generates `uv.lock`
3. Remove `requirements*.txt`, `setup.py`, `setup.cfg`
4. Add pre-commit hooks for ruff/mypy
5. Update CI to use `uv run`

## References
- [uv documentation](https://docs.astral.sh/uv/)
- [Ruff rules](https://docs.astral.sh/ruff/rules/)
- [Mypy strict mode](https://mypy.readthedocs.io/en/stable/mypy_config_file.html#strict-mode)