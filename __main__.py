# Lets you start the project with:  python .
import os, runpy
runpy.run_path(os.path.join(os.path.dirname(os.path.abspath(__file__)), "serve.py"), run_name="__main__")
