# hasta-lite: build the static library and run the golden-vector tests.
#
#   make test                       gcc (or $CC) with warnings as errors
#   make test CC=clang
#   make test SANITIZE=1            AddressSanitizer + UndefinedBehaviorSanitizer
#   make test SANITIZE=1 SANITIZERS=undefined SANITIZE_FLAGS=-fsanitize-trap=all
#                                   UBSan without a runtime library (for toolchains
#                                   that ship none, such as some clang packages)
#   make clean

CC ?= cc
CFLAGS ?= -O2
WARNINGS = -std=c99 -Wall -Wextra -Werror -pedantic -Wshadow -Wconversion -Wdouble-promotion
SANITIZERS ?= address,undefined
SANITIZE_FLAGS ?= -fno-sanitize-recover=all
ifeq ($(SANITIZE),1)
  CFLAGS += -g -fno-omit-frame-pointer -fsanitize=$(SANITIZERS) $(SANITIZE_FLAGS)
  LDFLAGS += -fsanitize=$(SANITIZERS) $(SANITIZE_FLAGS)
endif

BUILD = build
SRC = src/normalise.c src/static.c src/dynamic.c src/segmenter.c
OBJ = $(SRC:src/%.c=$(BUILD)/%.o)
LIB = $(BUILD)/libhasta_lite.a
TEST = $(BUILD)/test_main

.PHONY: all test clean

all: $(LIB)

$(BUILD):
	mkdir -p $(BUILD)

$(BUILD)/%.o: src/%.c include/hasta_lite.h src/internal.h | $(BUILD)
	$(CC) $(WARNINGS) $(CFLAGS) -Iinclude -c $< -o $@

$(LIB): $(OBJ)
	$(AR) rcs $@ $(OBJ)

$(TEST): test/test_main.c test/golden.h $(LIB)
	$(CC) $(WARNINGS) $(CFLAGS) -Iinclude -Isrc -Itest test/test_main.c $(LIB) $(LDFLAGS) -lm -o $@

test: $(TEST)
	./$(TEST)

clean:
	rm -rf $(BUILD)
