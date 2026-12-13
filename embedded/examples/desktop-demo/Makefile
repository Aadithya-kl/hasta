# hasta-lite desktop demo.
#
#   make run      build and classify frames.csv
#   make check    build, run and compare with expected-output.txt (used by CI)

CC ?= cc
CFLAGS ?= -O2
WARNINGS = -std=c99 -Wall -Wextra -Werror -pedantic
LITE = ../../hasta-lite
SRC = main.c $(wildcard $(LITE)/src/*.c)
BIN = build/desktop-demo

.PHONY: all run check clean

all: $(BIN)

$(BIN): $(SRC) presenter_pack.h $(LITE)/include/hasta_lite.h
	mkdir -p build
	$(CC) $(WARNINGS) $(CFLAGS) -I$(LITE)/include $(SRC) -lm -o $@

run: $(BIN)
	./$(BIN) frames.csv

check: $(BIN)
	./$(BIN) frames.csv > build/output.txt
	diff expected-output.txt build/output.txt

clean:
	rm -rf build
